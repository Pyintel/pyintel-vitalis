package cc.pyintel.vitalis.ui

import android.app.Application
import android.graphics.Bitmap
import android.net.Uri
import android.os.SystemClock
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import cc.pyintel.vitalis.data.AuthSession
import cc.pyintel.vitalis.data.ProfileMerger
import cc.pyintel.vitalis.data.SyncState
import cc.pyintel.vitalis.data.VitalisRepository
import cc.pyintel.vitalis.data.remote.ApiHttpException
import cc.pyintel.vitalis.data.remote.CloudScanStatus
import cc.pyintel.vitalis.data.remote.PushProfileResult
import cc.pyintel.vitalis.data.remote.VitalisApiClient
import cc.pyintel.vitalis.domain.BodyMeasurement
import cc.pyintel.vitalis.domain.BodyScanRecord
import cc.pyintel.vitalis.domain.BodyZone
import cc.pyintel.vitalis.domain.CarePlanRecord
import cc.pyintel.vitalis.domain.CyclePlanConfig
import cc.pyintel.vitalis.domain.GoalMilestone
import cc.pyintel.vitalis.domain.HabitDayLog
import cc.pyintel.vitalis.domain.MealTemplate
import cc.pyintel.vitalis.domain.RegionalBiometrics
import cc.pyintel.vitalis.domain.RegionalBiometricsEntry
import cc.pyintel.vitalis.domain.ScanAngle
import cc.pyintel.vitalis.domain.ScanBgModel
import cc.pyintel.vitalis.domain.ScanCalibration
import cc.pyintel.vitalis.domain.ScanStorageMode
import cc.pyintel.vitalis.domain.ThemeMode
import cc.pyintel.vitalis.domain.TrainingExercise
import cc.pyintel.vitalis.domain.TrainingPlanConfig
import cc.pyintel.vitalis.domain.TrainingRoutineDay
import cc.pyintel.vitalis.domain.UnitSystem
import cc.pyintel.vitalis.domain.VitalisMath
import cc.pyintel.vitalis.domain.VitalisProfile
import cc.pyintel.vitalis.domain.WorkoutSetEntry
import cc.pyintel.vitalis.domain.hasAnyMetric
import cc.pyintel.vitalis.hardware.BodyBackgroundRemover
import cc.pyintel.vitalis.hardware.HealthConnectManager
import cc.pyintel.vitalis.hardware.ScanCrypto
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.File
import java.time.Instant
import java.time.LocalDate
import java.util.UUID
import kotlin.math.abs
import kotlin.math.round

data class BgModelUiState(
    val playServicesReady: Boolean = false,
    val playServicesDownloading: Boolean = false,
    val playServicesProgress: Float = 0f,
    val tfliteReady: Boolean = false,
    val tfliteSizeBytes: Long = 0L,
    val tfliteDownloading: Boolean = false,
    val tfliteProgress: Float = 0f,
    val processingCutout: Boolean = false,
    val lastError: String? = null,
)

class VitalisViewModel(application: Application) : AndroidViewModel(application) {
    val repository = VitalisRepository(application.applicationContext)

    private val _profile = MutableStateFlow(VitalisProfile())
    val profile: StateFlow<VitalisProfile> = _profile.asStateFlow()

    // Fail-closed until profile loads from encrypted storage.
    private val _vaultUnlocked = MutableStateFlow(false)
    val vaultUnlocked: StateFlow<Boolean> = _vaultUnlocked.asStateFlow()

    private val _toast = MutableStateFlow<String?>(null)
    val toast: StateFlow<String?> = _toast.asStateFlow()

    private val _authSession = MutableStateFlow<AuthSession?>(null)
    val authSession: StateFlow<AuthSession?> = _authSession.asStateFlow()

    private val _syncStatus = MutableStateFlow("idle")
    val syncStatus: StateFlow<String> = _syncStatus.asStateFlow()

    private val _lastSyncedAt = MutableStateFlow<String?>(null)
    val lastSyncedAt: StateFlow<String?> = _lastSyncedAt.asStateFlow()

    private val _serverUrl = MutableStateFlow(VitalisApiClient.DEFAULT_CLOUD_API_URL)
    val serverUrl: StateFlow<String> = _serverUrl.asStateFlow()

    private val _authInitializing = MutableStateFlow(true)
    val authInitializing: StateFlow<Boolean> = _authInitializing.asStateFlow()

    private val _authLoading = MutableStateFlow(false)
    val authLoading: StateFlow<Boolean> = _authLoading.asStateFlow()

    private val _authError = MutableStateFlow<String?>(null)
    val authError: StateFlow<String?> = _authError.asStateFlow()

    private val _showPermissionsRationale = MutableStateFlow(false)
    val showPermissionsRationale: StateFlow<Boolean> = _showPermissionsRationale.asStateFlow()

    private val _scanStorageStatus = MutableStateFlow<CloudScanStatus?>(null)
    val scanStorageStatus: StateFlow<CloudScanStatus?> = _scanStorageStatus.asStateFlow()

    private val _bgModelStates = MutableStateFlow(BgModelUiState())
    val bgModelStates: StateFlow<BgModelUiState> = _bgModelStates.asStateFlow()

    private val _e2eeUnlocked = MutableStateFlow(false)
    val e2eeUnlocked: StateFlow<Boolean> = _e2eeUnlocked.asStateFlow()

    // Kept strictly in memory for the current session — never written to disk in plaintext.
    @Volatile
    private var e2eePassphrase: String? = null

    private val syncMutex = Mutex()
    private var cloudReady = false
    private var cloudVersion: Int? = null
    private var hasPendingLocalChanges = false
    private var pushJob: Job? = null
    private var lastResumeSyncMs = 0L

    init {
        viewModelScope.launch {
            val loaded = repository.loadProfile()
            _profile.value = loaded
            _vaultUnlocked.value = !loaded.biometricLockEnabled

            val syncState = repository.loadSyncState()
            cloudVersion = syncState.cloudVersion
            hasPendingLocalChanges = syncState.hasPendingLocalChanges

            val session = repository.loadAuthSession()
            if (session != null) {
                val normalized = VitalisApiClient.normalizeBaseUrl(session.serverUrl)
                val restored = session.copy(serverUrl = normalized)
                _serverUrl.value = normalized
                _authSession.value = restored
                syncNow()
                refreshCloudScanStatus()
            }
            refreshBgModelStates()
            _authInitializing.value = false
        }
    }

    fun buildOAuthLoginUrl(): String =
        "${VitalisApiClient.normalizeBaseUrl(_serverUrl.value)}/api/auth/mobile-start"

    fun showToast(message: String) {
        _toast.value = message
    }

    fun dismissToast() {
        _toast.value = null
    }

    fun clearAuthError() {
        _authError.value = null
    }

    fun reportOAuthError(message: String) {
        _authError.value = message
        showToast(message)
    }

    fun setShowPermissionsRationale(show: Boolean) {
        _showPermissionsRationale.value = show
    }

    fun setVaultUnlocked(unlocked: Boolean) {
        _vaultUnlocked.value = unlocked
    }

    fun onAppBackgrounded() {
        if (_profile.value.biometricLockEnabled) {
            _vaultUnlocked.value = false
        }
    }

    fun setServerUrl(url: String) {
        val validated = VitalisApiClient.validateBaseUrl(url).getOrElse { err ->
            val msg = err.message ?: "Invalid server URL."
            _authError.value = msg
            showToast(msg)
            return
        }
        val oldHost = VitalisApiClient.extractHost(_serverUrl.value)
        val newHost = VitalisApiClient.extractHost(validated)
        _serverUrl.value = validated
        _authError.value = null

        val current = _authSession.value
        if (current != null && oldHost != newHost) {
            // Host changed: clear active session so credentials/tokens never exfiltrate.
            pushJob?.cancel()
            pushJob = null
            cloudReady = false
            cloudVersion = null
            viewModelScope.launch {
                repository.clearAuthSession()
                repository.saveSyncState(SyncState(cloudVersion = null, hasPendingLocalChanges = hasPendingLocalChanges))
                _authSession.value = null
                _syncStatus.value = "idle"
                _lastSyncedAt.value = null
                showToast("Server changed — please sign in again")
            }
            return
        }

        if (current != null) {
            val updated = current.copy(serverUrl = validated)
            _authSession.value = updated
            viewModelScope.launch {
                repository.saveAuthSession(updated)
            }
        }
        showToast("Server URL updated")
    }

    fun signInWithCredentials(username: String, password: String, totp: String = "") {
        val trimmedUser = username.trim()
        if (trimmedUser.isEmpty() || password.isEmpty()) {
            _authError.value = "Username and password are required."
            return
        }
        viewModelScope.launch {
            _authLoading.value = true
            _authError.value = null
            runCatching {
                VitalisApiClient.loginWithCredentials(_serverUrl.value, trimmedUser, password, totp)
            }.onSuccess { result ->
                if (result.ok && result.sessionToken != null && result.user != null) {
                    completeSignIn(result.sessionToken, result.user.sub, result.user.name, result.user.email)
                } else {
                    _authError.value = result.error ?: "Invalid credentials."
                }
            }.onFailure { err ->
                _authError.value = err.message ?: "Network error reaching Vitalis auth server."
            }
            _authLoading.value = false
        }
    }

    fun startOidcBrowserSignIn(onOpenUrl: (String) -> Unit) {
        viewModelScope.launch {
            _authLoading.value = true
            _authError.value = null
            VitalisApiClient.fetchOidcAuthUrl(_serverUrl.value)
                .onSuccess { authUrl -> onOpenUrl(authUrl) }
                .onFailure { err ->
                    _authError.value = err.message ?: "OIDC SSO is not configured yet on the server."
                }
            _authLoading.value = false
        }
    }

    fun signInWithToken(token: String) {
        val trimmed = token.trim()
        if (trimmed.isEmpty()) {
            _authError.value = "Enter a valid PyIntel API key or Bearer token."
            return
        }
        viewModelScope.launch {
            _authLoading.value = true
            _authError.value = null
            runCatching {
                VitalisApiClient.createTokenSession(_serverUrl.value, trimmed)
            }.onSuccess { result ->
                if (result.ok && result.sessionToken != null && result.user != null) {
                    completeSignIn(result.sessionToken, result.user.sub, result.user.name, result.user.email)
                } else {
                    _authError.value = result.error ?: "Could not verify token with auth.pyintel.cc."
                }
            }.onFailure { err ->
                _authError.value = err.message ?: "Network error reaching Vitalis auth server."
            }
            _authLoading.value = false
        }
    }

    fun handleOAuthCallback(code: String) {
        val trimmed = code.trim()
        if (trimmed.isEmpty()) return
        viewModelScope.launch {
            _authLoading.value = true
            _authError.value = null
            runCatching {
                VitalisApiClient.exchangeOAuthCode(_serverUrl.value, trimmed)
            }.onSuccess { result ->
                if (result.ok && result.sessionToken != null && result.user != null) {
                    completeSignIn(result.sessionToken, result.user.sub, result.user.name, result.user.email)
                } else {
                    val msg = result.error ?: "OAuth sign-in failed."
                    _authError.value = msg
                    showToast(msg)
                }
            }.onFailure { err ->
                val msg = err.message ?: "Network error completing OAuth sign-in."
                _authError.value = msg
                showToast(msg)
            }
            _authLoading.value = false
        }
    }

    private suspend fun completeSignIn(
        token: String,
        sub: String,
        name: String?,
        email: String?,
    ) {
        val session = AuthSession(
            token = token,
            sub = sub,
            name = name,
            email = email,
            serverUrl = _serverUrl.value,
        )
        repository.saveAuthSession(session)
        _authSession.value = session
        _authError.value = null
        cloudReady = false
        showToast("Connected as ${email ?: name ?: sub}")
        syncNowInternal(session)
        refreshCloudScanStatus()
    }

    fun signOut() {
        val current = _authSession.value
        pushJob?.cancel()
        pushJob = null
        cloudReady = false
        cloudVersion = null
        hasPendingLocalChanges = false
        lockE2eePassphrase(silent = true)
        _scanStorageStatus.value = null
        viewModelScope.launch {
            if (current != null) {
                VitalisApiClient.logoutSession(current.serverUrl, current.token)
            }
            repository.clearAuthSession()
            repository.clearSyncState()
            _authSession.value = null
            _profile.value = VitalisProfile(themeMode = _profile.value.themeMode)
            _syncStatus.value = "idle"
            _lastSyncedAt.value = null
            _authError.value = null
            showToast("Signed out of PyIntel")
        }
    }

    fun syncNow() {
        val session = _authSession.value ?: return
        viewModelScope.launch {
            syncNowInternal(session)
        }
    }

    fun syncFromLifecycleResume() {
        val session = _authSession.value ?: return
        val now = SystemClock.elapsedRealtime()
        if (lastResumeSyncMs != 0L && now - lastResumeSyncMs < RESUME_SYNC_DEBOUNCE_MS) return
        lastResumeSyncMs = now
        viewModelScope.launch {
            syncNowInternal(session)
        }
    }

    private suspend fun handleUnauthorized(session: AuthSession) {
        if (_authSession.value?.token != session.token) return
        pushJob?.cancel()
        pushJob = null
        cloudReady = false
        // Preserve local profile and hasPendingLocalChanges so offline edits are never lost.
        repository.clearAuthSession()
        _authSession.value = null
        _syncStatus.value = "idle"
        _authError.value = "Session expired. Please sign in again."
        showToast("Session expired — please sign in again")
    }

    private suspend fun syncNowInternal(session: AuthSession) {
        // Cancel any pending debounced push before pulling so it cannot race the merge.
        pushJob?.cancel()
        pushJob = null
        syncMutex.withLock {
            if (_authSession.value?.token != session.token) return
            _syncStatus.value = "syncing"
            _authError.value = null
            lastResumeSyncMs = SystemClock.elapsedRealtime()
            runCatching {
                val remote = VitalisApiClient.fetchCloudProfile(session.serverUrl, session.token)
                if (_authSession.value?.token != session.token) return

                if (remote.exists && remote.profile != null) {
                    val merged = ProfileMerger.merge(remote = remote.profile, local = _profile.value)
                    _profile.value = merged
                    repository.saveProfile(merged)
                    cloudVersion = remote.version
                    _lastSyncedAt.value = remote.updatedAt

                    if (hasPendingLocalChanges) {
                        pushWithConflictRetryLocked(session, merged, remote.version)
                    } else {
                        repository.saveSyncState(SyncState(cloudVersion = cloudVersion, hasPendingLocalChanges = false))
                    }
                } else {
                    pushWithConflictRetryLocked(session, _profile.value, null)
                }
                cloudReady = true
                _syncStatus.value = "synced"
            }.onFailure { err ->
                if (err is CancellationException) throw err
                if (_authSession.value?.token != session.token) return
                if (err is ApiHttpException && err.statusCode == 401) {
                    handleUnauthorized(session)
                } else {
                    _syncStatus.value = "error"
                    _authError.value = err.message ?: "Cloud sync failed."
                }
            }
        }
    }

    private suspend fun pushWithConflictRetryLocked(
        session: AuthSession,
        profileToPush: VitalisProfile,
        baseVersion: Int?,
        maxRetries: Int = 3,
    ) {
        var currentProfile = profileToPush
        var currentVersion = baseVersion

        for (attempt in 0..maxRetries) {
            val result = VitalisApiClient.pushCloudProfile(
                baseUrl = session.serverUrl,
                token = session.token,
                profile = currentProfile,
                baseVersion = currentVersion,
            )
            if (_authSession.value?.token != session.token) return

            when (result) {
                is PushProfileResult.Success -> {
                    cloudVersion = result.version ?: cloudVersion
                    _lastSyncedAt.value = result.updatedAt
                    hasPendingLocalChanges = false
                    repository.saveSyncState(SyncState(cloudVersion = cloudVersion, hasPendingLocalChanges = false))
                    return
                }
                is PushProfileResult.Conflict -> {
                    val conflictRemote = result.profile
                    val merged = if (conflictRemote != null) {
                        ProfileMerger.merge(remote = conflictRemote, local = _profile.value)
                    } else {
                        _profile.value
                    }
                    _profile.value = merged
                    repository.saveProfile(merged)
                    currentProfile = merged
                    currentVersion = result.version
                    cloudVersion = result.version ?: cloudVersion

                    if (attempt == maxRetries) {
                        hasPendingLocalChanges = true
                        repository.saveSyncState(SyncState(cloudVersion = cloudVersion, hasPendingLocalChanges = true))
                        throw ApiHttpException(409, result.message)
                    }
                }
            }
        }
    }

    internal fun mergeCloudProfile(remote: VitalisProfile, local: VitalisProfile): VitalisProfile =
        ProfileMerger.merge(remote = remote, local = local)

    private fun scheduleCloudPush() {
        hasPendingLocalChanges = true
        viewModelScope.launch {
            repository.saveSyncState(
                SyncState(cloudVersion = cloudVersion, hasPendingLocalChanges = true),
            )
        }
        val session = _authSession.value ?: return
        if (!cloudReady) return
        pushJob?.cancel()
        _syncStatus.value = "syncing"
        pushJob = viewModelScope.launch {
            delay(700L)
            syncMutex.withLock {
                if (_authSession.value?.token != session.token) return@withLock
                runCatching {
                    pushWithConflictRetryLocked(session, _profile.value, cloudVersion)
                    _syncStatus.value = "synced"
                }.onFailure { err ->
                    if (err is CancellationException) throw err
                    if (_authSession.value?.token != session.token) return@withLock
                    if (err is ApiHttpException && err.statusCode == 401) {
                        handleUnauthorized(session)
                    } else {
                        _syncStatus.value = "error"
                        _authError.value = err.message ?: "Cloud push failed."
                    }
                }
            }
        }
    }

    private fun updateProfile(
        transform: (VitalisProfile) -> VitalisProfile,
        notice: String? = null,
        syncToCloud: Boolean = true,
    ) {
        val transformed = transform(_profile.value)
        val next = if (syncToCloud) {
            transformed.copy(updatedAt = Instant.now().toString())
        } else {
            transformed
        }
        _profile.value = next
        viewModelScope.launch {
            repository.saveProfile(next)
        }
        if (syncToCloud) {
            scheduleCloudPush()
        }
        if (notice != null) showToast(notice)
    }

    fun setUnitSystem(unit: UnitSystem) {
        updateProfile({ it.copy(unitSystem = unit) })
    }

    fun cycleTheme() {
        updateProfile(
            {
                val next = when (it.themeMode) {
                    ThemeMode.LIGHT -> ThemeMode.DARK
                    ThemeMode.DARK -> ThemeMode.AUTO
                    ThemeMode.AUTO -> ThemeMode.LIGHT
                }
                it.copy(themeMode = next)
            },
            syncToCloud = false,
        )
    }

    fun setThemeMode(mode: ThemeMode) {
        updateProfile({ it.copy(themeMode = mode) }, syncToCloud = false)
    }

    fun setBiometricLock(enabled: Boolean) {
        updateProfile(
            { it.copy(biometricLockEnabled = enabled) },
            if (enabled) "Biometric vault lock enabled" else "Biometric vault lock disabled",
            syncToCloud = false,
        )
        if (!enabled) _vaultUnlocked.value = true
    }

    fun setBiometricProfile(
        ageYears: Int?,
        biologicalSex: String?,
        activityMultiplier: Double?,
    ) {
        val normalizedSex = biologicalSex?.lowercase()?.takeIf { it == "male" || it == "female" }
        val normalizedAge = ageYears?.takeIf { it in 10..120 }
        val normalizedActivity = activityMultiplier?.takeIf { it.isFinite() && it in 1.0..2.6 }
        updateProfile(
            {
                it.copy(
                    ageYears = normalizedAge,
                    biologicalSex = normalizedSex,
                    activityMultiplier = normalizedActivity,
                )
            },
            "Biometric profile updated",
        )
    }

    fun setTargetWeightKg(kg: Double?) {
        updateProfile({ it.copy(targetWeightKg = kg) }, "Target weight updated")
    }

    fun addMeasurement(
        recordedAt: String,
        weightKg: Double,
        heightCm: Double,
        restingHrBpm: Int? = null,
        waistCm: Double? = null,
        bodyFatPct: Double? = null,
        systolicBp: Int? = null,
        diastolicBp: Int? = null,
        notes: String? = null,
        writeToHealthConnect: Boolean = true,
    ) {
        val roundedWeight = round(weightKg * 100.0) / 100.0
        val roundedHeight = round(heightCm * 10.0) / 10.0
        val bmi = VitalisMath.calculateBmi(roundedWeight, roundedHeight)
        val entry = BodyMeasurement(
            id = UUID.randomUUID().toString(),
            recordedAt = recordedAt,
            weightKg = roundedWeight,
            heightCm = roundedHeight,
            bmi = bmi,
            restingHrBpm = restingHrBpm,
            waistCm = waistCm,
            bodyFatPct = bodyFatPct,
            notes = notes?.takeIf { it.isNotBlank() },
        )
        updateProfile(
            { current ->
                val updatedRegional = if (bodyFatPct != null || systolicBp != null || diastolicBp != null) {
                    current.regional.copy(
                        bodyFatPct = bodyFatPct ?: current.regional.bodyFatPct,
                        systolicBp = systolicBp ?: current.regional.systolicBp,
                        diastolicBp = diastolicBp ?: current.regional.diastolicBp,
                        updatedAt = recordedAt,
                    )
                } else {
                    current.regional
                }
                val entryValues = RegionalBiometrics(
                    bodyFatPct = bodyFatPct,
                    systolicBp = systolicBp,
                    diastolicBp = diastolicBp,
                )
                val nextHistory = if (entryValues.hasAnyMetric()) {
                    appendRegionalHistoryEntry(
                        current = current,
                        values = entryValues,
                        recordedAt = recordedAt,
                        source = "Check-In",
                    )
                } else {
                    current.regionalHistory
                }
                current.copy(
                    heightCm = entry.heightCm,
                    regional = updatedRegional,
                    regionalHistory = nextHistory,
                    measurements = (current.measurements + entry).sortedBy {
                        VitalisMath.parseEpochMillisOrNull(it.recordedAt) ?: 0L
                    },
                )
            },
            "Logged check-in · BMI $bmi",
        )
        if (writeToHealthConnect) {
            viewModelScope.launch {
                runCatching {
                    HealthConnectManager.writeVitals(
                        context = getApplication<Application>().applicationContext,
                        recordedAt = recordedAt,
                        weightKg = entry.weightKg,
                        heightCm = entry.heightCm,
                        bodyFatPct = bodyFatPct,
                        restingHrBpm = restingHrBpm,
                        systolicBp = systolicBp,
                        diastolicBp = diastolicBp,
                        recordId = entry.id,
                    )
                }
            }
        }
    }

    fun updateMeasurement(entry: BodyMeasurement) {
        val roundedWeight = round(entry.weightKg * 100.0) / 100.0
        val roundedHeight = round(entry.heightCm * 10.0) / 10.0
        val bmi = VitalisMath.calculateBmi(roundedWeight, roundedHeight)
        val updated = entry.copy(
            weightKg = roundedWeight,
            heightCm = roundedHeight,
            bmi = bmi,
            notes = entry.notes?.takeIf { it.isNotBlank() },
        )
        updateProfile(
            { current ->
                val nextList = current.measurements
                    .map { if (it.id == updated.id) updated else it }
                    .sortedBy { it.recordedAt }
                val latest = nextList.lastOrNull()
                current.copy(
                    heightCm = latest?.heightCm ?: current.heightCm,
                    measurements = nextList,
                )
            },
            "Check-in updated · BMI $bmi",
        )
    }

    fun logBloodPressure(
        recordedAt: String,
        systolicBp: Int,
        diastolicBp: Int,
    ) {
        val ts = recordedAt.trim().ifEmpty { Instant.now().toString() }
        updateProfile(
            { current ->
                val bpValues = RegionalBiometrics(
                    systolicBp = systolicBp,
                    diastolicBp = diastolicBp,
                )
                val nextHistory = appendRegionalHistoryEntry(
                    current = current,
                    values = bpValues,
                    recordedAt = ts,
                    source = "Blood Pressure",
                )
                current.copy(
                    regional = current.regional.copy(
                        systolicBp = systolicBp,
                        diastolicBp = diastolicBp,
                        updatedAt = ts,
                    ),
                    regionalHistory = nextHistory,
                )
            },
            "Logged BP $systolicBp/$diastolicBp mmHg",
        )
        viewModelScope.launch {
            runCatching {
                HealthConnectManager.writeVitals(
                    context = getApplication<Application>().applicationContext,
                    recordedAt = ts,
                    systolicBp = systolicBp,
                    diastolicBp = diastolicBp,
                )
            }
        }
    }

    fun logCameraPulse(bpm: Int, hrvMs: Int?) {
        val summaryNotice = if (hrvMs != null) {
            "Saved pulse $bpm bpm · HRV $hrvMs ms"
        } else {
            "Saved pulse $bpm bpm"
        }
        if (hrvMs != null) {
            updateRegional(
                patch = { copy(hrvMs = hrvMs) },
                notice = summaryNotice,
                source = "Camera PPG",
            )
        }
        val latest = _profile.value.measurements.lastOrNull()
        val today = LocalDate.now().toString()
        when {
            latest != null && latest.recordedAt.startsWith(today) -> {
                updateMeasurement(latest.copy(restingHrBpm = bpm))
                showToast(summaryNotice)
            }
            latest != null -> {
                addMeasurement(
                    recordedAt = Instant.now().toString(),
                    weightKg = latest.weightKg,
                    heightCm = latest.heightCm,
                    restingHrBpm = bpm,
                    notes = "Camera PPG pulse",
                )
                showToast(summaryNotice)
            }
            else -> {
                showToast(
                    if (hrvMs != null) "Saved HRV" else "Log weight once to attach pulse history",
                )
            }
        }
    }

    fun deleteMeasurement(id: String) {
        updateProfile(
            {
                it.copy(
                    measurements = it.measurements.filterNot { m -> m.id == id },
                    deletedIds = it.deletedIds.copy(
                        measurements = (it.deletedIds.measurements + id).distinct(),
                    ),
                )
            },
            "Check-in removed",
        )
    }

    fun updateRegional(
        patch: RegionalBiometrics.() -> RegionalBiometrics,
        notice: String = "Saved regional stats",
        recordedAt: String? = null,
        source: String = "Regional Log",
    ) {
        val ts = recordedAt?.trim()?.takeIf { it.isNotEmpty() } ?: Instant.now().toString()
        updateProfile(
            { current ->
                val patched = current.regional.patch().copy(updatedAt = ts)
                val diff = diffRegional(current.regional, patched)
                val nextHistory = if (diff != null && diff.hasAnyMetric()) {
                    appendRegionalHistoryEntry(
                        current = current,
                        values = diff,
                        recordedAt = ts,
                        source = source,
                    )
                } else {
                    current.regionalHistory
                }
                current.copy(
                    regional = patched,
                    regionalHistory = nextHistory,
                )
            },
            notice,
        )
    }

    fun saveMeasurementsFromCalipers(
        chestCm: Double? = null,
        waistCm: Double? = null,
        hipsCm: Double? = null,
    ) {
        val ts = Instant.now().toString()
        updateProfile(
            { current ->
                val nextRegional = current.regional.copy(
                    chestCm = chestCm ?: current.regional.chestCm,
                    hipsCm = hipsCm ?: current.regional.hipsCm,
                    updatedAt = ts,
                )
                val diff = RegionalBiometrics(chestCm = chestCm, hipsCm = hipsCm)
                val nextHistory = if (diff.hasAnyMetric()) {
                    appendRegionalHistoryEntry(
                        current = current,
                        values = diff,
                        recordedAt = ts,
                        source = "Caliper Lab",
                    )
                } else {
                    current.regionalHistory
                }
                val nextMeasurements = if (waistCm != null && current.measurements.isNotEmpty()) {
                    val last = current.measurements.last()
                    current.measurements.dropLast(1) + last.copy(waistCm = waistCm)
                } else {
                    current.measurements
                }
                current.copy(
                    regional = nextRegional,
                    regionalHistory = nextHistory,
                    measurements = nextMeasurements,
                )
            },
            "Applied caliper measurements",
        )
    }

    private fun appendRegionalHistoryEntry(
        current: VitalisProfile,
        values: RegionalBiometrics,
        recordedAt: String,
        source: String?,
    ): List<RegionalBiometricsEntry> {
        val base = current.regionalHistory.toMutableList()
        if (base.isEmpty() && current.regional.hasAnyMetric()) {
            val prevTs = current.regional.updatedAt?.takeIf { it.isNotBlank() } ?: recordedAt
            base.add(
                RegionalBiometricsEntry(
                    id = UUID.randomUUID().toString(),
                    recordedAt = prevTs,
                    source = "Snapshot",
                    values = current.regional.copy(updatedAt = null),
                ),
            )
        }
        base.add(
            RegionalBiometricsEntry(
                id = UUID.randomUUID().toString(),
                recordedAt = recordedAt,
                source = source,
                values = values.copy(updatedAt = null),
            ),
        )
        return base.sortedWith(
            compareBy({ VitalisMath.parseEpochMillisOrNull(it.recordedAt) ?: 0L }, { it.recordedAt }, { it.id }),
        )
    }

    private fun diffRegional(before: RegionalBiometrics, after: RegionalBiometrics): RegionalBiometrics? {
        val d = RegionalBiometrics(
            neckCm = after.neckCm.takeIf { it != null && it != before.neckCm },
            sleepHours = after.sleepHours.takeIf { it != null && it != before.sleepHours },
            hrvMs = after.hrvMs.takeIf { it != null && it != before.hrvMs },
            hydrationLiters = after.hydrationLiters.takeIf { it != null && it != before.hydrationLiters },
            chestCm = after.chestCm.takeIf { it != null && it != before.chestCm },
            chestBreadthCm = after.chestBreadthCm.takeIf { it != null && it != before.chestBreadthCm },
            shoulderCm = after.shoulderCm.takeIf { it != null && it != before.shoulderCm },
            systolicBp = after.systolicBp.takeIf { it != null && it != before.systolicBp },
            diastolicBp = after.diastolicBp.takeIf { it != null && it != before.diastolicBp },
            spo2Pct = after.spo2Pct.takeIf { it != null && it != before.spo2Pct },
            respirationBpm = after.respirationBpm.takeIf { it != null && it != before.respirationBpm },
            hipsCm = after.hipsCm.takeIf { it != null && it != before.hipsCm },
            bodyFatPct = after.bodyFatPct.takeIf { it != null && it != before.bodyFatPct },
            bicepRightCm = after.bicepRightCm.takeIf { it != null && it != before.bicepRightCm },
            bicepLeftCm = after.bicepLeftCm.takeIf { it != null && it != before.bicepLeftCm },
            forearmCm = after.forearmCm.takeIf { it != null && it != before.forearmCm },
            gripStrengthKg = after.gripStrengthKg.takeIf { it != null && it != before.gripStrengthKg },
            thighCm = after.thighCm.takeIf { it != null && it != before.thighCm },
            calfCm = after.calfCm.takeIf { it != null && it != before.calfCm },
            dailySteps = after.dailySteps.takeIf { it != null && it != before.dailySteps },
        )
        return d.takeIf { it.hasAnyMetric() }
    }

    fun addWorkoutSet(
        recordedAt: String,
        exercise: String,
        zone: BodyZone,
        weightKg: Double,
        reps: Int,
        sets: Int,
        rpe: Double? = null,
        notes: String? = null,
    ) {
        val entry = WorkoutSetEntry(
            id = UUID.randomUUID().toString(),
            recordedAt = recordedAt,
            exercise = exercise.trim(),
            zone = zone,
            weightKg = weightKg.coerceAtLeast(0.0),
            reps = reps.coerceAtLeast(1),
            sets = sets.coerceAtLeast(1),
            rpe = rpe,
            notes = notes?.trim()?.takeIf { it.isNotBlank() },
        )
        updateProfile(
            { it.copy(workouts = (it.workouts + entry).sortedBy { w -> w.recordedAt }) },
            "Logged ${entry.exercise} (${entry.sets}×${entry.reps})",
        )
    }

    fun updateWorkoutSet(entry: WorkoutSetEntry) {
        val updated = entry.copy(
            exercise = entry.exercise.trim(),
            weightKg = entry.weightKg.coerceAtLeast(0.0),
            reps = entry.reps.coerceAtLeast(1),
            sets = entry.sets.coerceAtLeast(1),
            notes = entry.notes?.takeIf { it.isNotBlank() },
        )
        updateProfile(
            { current ->
                current.copy(
                    workouts = current.workouts
                        .map { if (it.id == updated.id) updated else it }
                        .sortedBy { w -> w.recordedAt },
                )
            },
            "Updated ${updated.exercise}",
        )
    }

    fun deleteWorkoutSet(id: String) {
        updateProfile(
            {
                it.copy(
                    workouts = it.workouts.filterNot { w -> w.id == id },
                    deletedIds = it.deletedIds.copy(
                        workouts = (it.deletedIds.workouts + id).distinct(),
                    ),
                )
            },
            "Workout entry removed",
        )
    }

    fun saveScanFromFile(
        file: File,
        angle: ScanAngle,
        recordedAt: String = LocalDate.now().toString(),
        weightKg: Double? = null,
        waistCm: Double? = null,
        chestCm: Double? = null,
        hipsCm: Double? = null,
        notes: String? = null,
    ) {
        viewModelScope.launch {
            runCatching { repository.saveScanFromFile(file) }
                .onSuccess { fileName ->
                    val record = BodyScanRecord(
                        id = UUID.randomUUID().toString(),
                        recordedAt = recordedAt,
                        angle = angle,
                        imageFileName = fileName,
                        weightKg = weightKg,
                        waistCm = waistCm,
                        chestCm = chestCm,
                        hipsCm = hipsCm,
                        notes = notes?.takeIf { it.isNotBlank() },
                        imageMime = "image/jpeg",
                    )
                    updateProfile(
                        { it.copy(scans = (it.scans + record).sortedBy { s -> s.recordedAt }) },
                        "Saved ${angle.name.lowercase()} scan privately",
                    )
                    uploadScanImageToCloud(record)
                }
                .onFailure {
                    showToast("Failed to save scan photo")
                }
        }
    }

    fun saveScanFromUri(
        uri: Uri,
        angle: ScanAngle,
        recordedAt: String = LocalDate.now().toString(),
        weightKg: Double? = null,
        waistCm: Double? = null,
        chestCm: Double? = null,
        hipsCm: Double? = null,
    ) {
        viewModelScope.launch {
            runCatching { repository.saveScanFromUri(uri) }
                .onSuccess { fileName ->
                    val record = BodyScanRecord(
                        id = UUID.randomUUID().toString(),
                        recordedAt = recordedAt,
                        angle = angle,
                        imageFileName = fileName,
                        weightKg = weightKg,
                        waistCm = waistCm,
                        chestCm = chestCm,
                        hipsCm = hipsCm,
                        imageMime = "image/jpeg",
                    )
                    updateProfile(
                        { it.copy(scans = (it.scans + record).sortedBy { s -> s.recordedAt }) },
                        "Imported ${angle.name.lowercase()} scan privately",
                    )
                    uploadScanImageToCloud(record)
                }
                .onFailure {
                    showToast("Failed to import photo")
                }
        }
    }

    // -------------------------------------------------------------------------
    // Dual Background Remover Models & R2 / E2EE Scan Cloud Storage
    // -------------------------------------------------------------------------

    fun refreshCloudScanStatus() {
        val baseUrl = _authSession.value?.serverUrl ?: _serverUrl.value
        val token = _authSession.value?.token
        viewModelScope.launch {
            _scanStorageStatus.value = VitalisApiClient.fetchCloudScanStatus(baseUrl, token)
        }
    }

    fun refreshBgModelStates() {
        val ctx = getApplication<Application>().applicationContext
        val tfliteReady = BodyBackgroundRemover.isTfliteModelDownloaded(ctx)
        val tfliteSize = BodyBackgroundRemover.tfliteModelSizeBytes(ctx)
        _bgModelStates.value = _bgModelStates.value.copy(
            tfliteReady = tfliteReady,
            tfliteSizeBytes = tfliteSize,
        )
        viewModelScope.launch {
            val ps = BodyBackgroundRemover.checkPlayServicesModelStatus(ctx)
            _bgModelStates.value = _bgModelStates.value.copy(
                playServicesReady = ps.ready,
                lastError = ps.message ?: _bgModelStates.value.lastError,
            )
        }
    }

    fun unlockE2eePassphrase(pass: String) {
        val trimmed = pass
        if (trimmed.length < 4) {
            showToast("Passphrase must be at least 4 characters")
            return
        }
        e2eePassphrase = trimmed
        _e2eeUnlocked.value = true
        showToast("E2EE scan encryption unlocked for this session")
    }

    fun lockE2eePassphrase(silent: Boolean = false) {
        e2eePassphrase = null
        _e2eeUnlocked.value = false
        if (!silent) showToast("E2EE scan passphrase locked")
    }

    // -------------------------------------------------------------------------
    // Care Plans, Medications & Doctor Messages
    // -------------------------------------------------------------------------

    fun importCarePlan(plan: CarePlanRecord) {
        updateProfile(
            { cur ->
                val remaining = cur.carePlans.filterNot { it.id == plan.id }
                val nextPlans = (remaining + plan).sortedWith(compareBy({ it.messageDate }, { it.id }))
                val nextDeleted = cur.deletedIds.copy(carePlans = cur.deletedIds.carePlans.filterNot { it == plan.id })
                cur.copy(carePlans = nextPlans, deletedIds = nextDeleted)
            },
            "Saved care plan · ${plan.medications.size} med(s), ${plan.followUps.size} follow-up(s)",
        )
    }

    fun deleteCarePlan(planId: String) {
        updateProfile(
            { cur ->
                val nextPlans = cur.carePlans.filterNot { it.id == planId }
                val nextDeleted = cur.deletedIds.copy(carePlans = (cur.deletedIds.carePlans + planId).distinct().sorted())
                cur.copy(carePlans = nextPlans, deletedIds = nextDeleted)
            },
            "Care plan removed",
        )
    }

    fun toggleCareMedicationDose(planId: String, medicationId: String, dateIso: String = LocalDate.now().toString()) {
        updateProfile(
            { cur ->
                val nextPlans = cur.carePlans.map { p ->
                    if (p.id != planId) p
                    else p.copy(
                        medications = p.medications.map { m ->
                            if (m.id != medicationId) m
                            else {
                                val nextDates = if (dateIso in m.takenDates) {
                                    m.takenDates.filterNot { it == dateIso }
                                } else {
                                    (m.takenDates + dateIso).distinct().sorted()
                                }
                                m.copy(takenDates = nextDates)
                            }
                        }
                    )
                }
                cur.copy(carePlans = nextPlans)
            },
            null,
        )
    }

    fun toggleCareFollowUp(planId: String, followUpId: String) {
        val nowIso = java.time.Instant.now().toString()
        updateProfile(
            { cur ->
                val nextPlans = cur.carePlans.map { p ->
                    if (p.id != planId) p
                    else p.copy(
                        followUps = p.followUps.map { f ->
                            if (f.id != followUpId) f
                            else {
                                val nextDone = !f.completed
                                f.copy(
                                    completed = nextDone,
                                    completedAt = if (nextDone) nowIso else null,
                                )
                            }
                        }
                    )
                }
                cur.copy(carePlans = nextPlans)
            },
            null,
        )
    }

    fun setScanStorageMode(mode: ScanStorageMode) {
        val label = when (mode) {
            ScanStorageMode.LOCAL_ONLY -> "Scans kept strictly local on this device"
            ScanStorageMode.PRIVATE_R2 -> "Scans set to Private Auth-Gated R2 sync"
            ScanStorageMode.E2EE_R2 -> "Scans set to Zero-Knowledge E2EE R2 backup"
        }
        updateProfile({ it.copy(scanStorageMode = mode) }, label)
        if (mode != ScanStorageMode.LOCAL_ONLY) {
            refreshCloudScanStatus()
        }
    }

    fun setScanBgModel(model: ScanBgModel) {
        val label = when (model) {
            ScanBgModel.PLAY_SERVICES -> "Background remover: Play Services Subject Segmentation"
            ScanBgModel.TFLITE -> "Background remover: Offline TFLite Selfie Segmenter"
        }
        updateProfile({ it.copy(scanBgModel = model) }, label, syncToCloud = false)
    }

    fun downloadPlayServicesBgModel() {
        if (_bgModelStates.value.playServicesDownloading) return
        val ctx = getApplication<Application>().applicationContext
        _bgModelStates.value = _bgModelStates.value.copy(
            playServicesDownloading = true,
            playServicesProgress = 0f,
            lastError = null,
        )
        viewModelScope.launch {
            val result = BodyBackgroundRemover.downloadPlayServicesModel(ctx) { progress ->
                _bgModelStates.value = _bgModelStates.value.copy(playServicesProgress = progress)
            }
            result.onSuccess {
                _bgModelStates.value = _bgModelStates.value.copy(
                    playServicesReady = true,
                    playServicesDownloading = false,
                    playServicesProgress = 1f,
                    lastError = null,
                )
                showToast("Play Services background remover is ready")
            }.onFailure { err ->
                val msg = err.message ?: "Failed to download Play Services model"
                _bgModelStates.value = _bgModelStates.value.copy(
                    playServicesDownloading = false,
                    lastError = msg,
                )
                showToast(msg)
            }
        }
    }

    fun downloadTfliteBgModel() {
        if (_bgModelStates.value.tfliteDownloading) return
        val ctx = getApplication<Application>().applicationContext
        _bgModelStates.value = _bgModelStates.value.copy(
            tfliteDownloading = true,
            tfliteProgress = 0f,
            lastError = null,
        )
        viewModelScope.launch {
            val result = BodyBackgroundRemover.downloadTfliteModel(ctx) { progress ->
                _bgModelStates.value = _bgModelStates.value.copy(tfliteProgress = progress)
            }
            result.onSuccess { file ->
                _bgModelStates.value = _bgModelStates.value.copy(
                    tfliteReady = true,
                    tfliteSizeBytes = file.length(),
                    tfliteDownloading = false,
                    tfliteProgress = 1f,
                    lastError = null,
                )
                showToast("TFLite Selfie Segmenter downloaded (${file.length() / 1024} KB)")
            }.onFailure { err ->
                val msg = err.message ?: "Failed to download TFLite model"
                _bgModelStates.value = _bgModelStates.value.copy(
                    tfliteDownloading = false,
                    lastError = msg,
                )
                showToast(msg)
            }
        }
    }

    fun deleteTfliteBgModel() {
        val ctx = getApplication<Application>().applicationContext
        BodyBackgroundRemover.deleteTfliteModel(ctx)
        _bgModelStates.value = _bgModelStates.value.copy(
            tfliteReady = false,
            tfliteSizeBytes = 0L,
            tfliteProgress = 0f,
        )
        showToast("Deleted offline TFLite model")
    }

    /**
     * Decodes a captured [sourceFile] or picked [sourceUri], optionally removes the background
     * on-device using [engine], saves privately in `filesDir/vitalis_scans/`, and automatically
     * backs up to Cloudflare R2 when `scanStorageMode != LOCAL_ONLY` and signed in.
     */
    fun removeBackgroundAndSaveScan(
        sourceFile: File? = null,
        sourceUri: Uri? = null,
        angle: ScanAngle,
        recordedAt: String = LocalDate.now().toString(),
        weightKg: Double? = null,
        waistCm: Double? = null,
        chestCm: Double? = null,
        hipsCm: Double? = null,
        notes: String? = null,
        removeBackground: Boolean = true,
        transparent: Boolean = false,
        engine: ScanBgModel = _profile.value.scanBgModel,
    ) {
        if (sourceFile == null && sourceUri == null) {
            showToast("No scan image provided")
            return
        }
        viewModelScope.launch {
            _bgModelStates.value = _bgModelStates.value.copy(
                processingCutout = true,
                lastError = null,
            )
            val ctx = getApplication<Application>().applicationContext
            var decoded: Bitmap? = null
            var cutout: Bitmap? = null
            try {
                decoded = when {
                    sourceFile != null -> repository.decodeScanBitmapFromFile(sourceFile)
                    else -> repository.decodeScanBitmapFromUri(sourceUri!!)
                }

                var cutoutApplied = false
                val bitmapToSave: Bitmap = if (removeBackground) {
                    val segResult = BodyBackgroundRemover.removeBackground(
                        context = ctx,
                        bitmap = decoded,
                        engine = engine,
                        transparent = transparent,
                    )
                    segResult.fold(
                        onSuccess = { out ->
                            cutout = out
                            cutoutApplied = true
                            out
                        },
                        onFailure = { err ->
                            val msg = err.message ?: "Background remover unavailable"
                            _bgModelStates.value = _bgModelStates.value.copy(lastError = msg)
                            showToast("Saved original — $msg")
                            decoded
                        },
                    )
                } else {
                    decoded
                }

                val (fileName, mime) = repository.saveScanCutoutBitmap(
                    bitmap = bitmapToSave,
                    asTransparentPng = cutoutApplied && transparent,
                )
                val record = BodyScanRecord(
                    id = UUID.randomUUID().toString(),
                    recordedAt = recordedAt,
                    angle = angle,
                    imageFileName = fileName,
                    weightKg = weightKg,
                    waistCm = waistCm,
                    chestCm = chestCm,
                    hipsCm = hipsCm,
                    notes = notes?.takeIf { it.isNotBlank() },
                    cutoutRemoved = cutoutApplied,
                    imageMime = mime,
                )
                updateProfile(
                    { it.copy(scans = (it.scans + record).sortedBy { s -> s.recordedAt }) },
                    if (cutoutApplied) {
                        "Saved ${angle.name.lowercase()} cutout privately"
                    } else {
                        "Saved ${angle.name.lowercase()} scan privately"
                    },
                )
                uploadScanImageToCloud(record)
            } catch (ce: CancellationException) {
                throw ce
            } catch (e: Exception) {
                showToast(e.message ?: "Failed to process scan photo")
            } finally {
                if (cutout != null && cutout !== decoded) {
                    runCatching { cutout?.recycle() }
                }
                runCatching { decoded?.recycle() }
                if (sourceFile != null) {
                    runCatching { if (sourceFile.exists()) sourceFile.delete() }
                }
                _bgModelStates.value = _bgModelStates.value.copy(processingCutout = false)
            }
        }
    }

    private fun uploadScanImageToCloud(record: BodyScanRecord) {
        val mode = _profile.value.scanStorageMode
        if (mode == ScanStorageMode.LOCAL_ONLY) return
        val session = _authSession.value ?: return
        val origMime = record.imageMime ?: "image/webp"

        viewModelScope.launch {
            val rawBytes = repository.readScanBytes(record.imageFileName) ?: return@launch
            val encrypted = mode == ScanStorageMode.E2EE_R2
            val payloadBytes: ByteArray
            val contentType: String

            if (encrypted) {
                val pass = e2eePassphrase
                if (pass.isNullOrEmpty()) {
                    showToast("Saved locally — unlock E2EE passphrase to back up to R2")
                    return@launch
                }
                val encResult = runCatching {
                    withContext(Dispatchers.Default) {
                        ScanCrypto.encrypt(rawBytes, pass)
                    }
                }
                payloadBytes = encResult.getOrElse { err ->
                    showToast(err.message ?: "E2EE scan encryption failed")
                    return@launch
                }
                contentType = "application/octet-stream"
            } else {
                payloadBytes = rawBytes
                contentType = origMime
            }

            VitalisApiClient.uploadCloudScanImage(
                baseUrl = session.serverUrl,
                token = session.token,
                scanId = record.id,
                bytes = payloadBytes,
                contentType = contentType,
                encrypted = encrypted,
                origMime = origMime,
                cutout = record.cutoutRemoved,
            ).onSuccess {
                updateProfile(
                    { current ->
                        current.copy(
                            scans = current.scans.map { s ->
                                if (s.id == record.id) {
                                    s.copy(
                                        cloudStored = true,
                                        cloudEncrypted = encrypted,
                                        imageMime = origMime,
                                    )
                                } else {
                                    s
                                }
                            },
                        )
                    },
                    if (encrypted) "Backed up E2EE cutout to R2" else "Backed up scan to Private R2",
                )
            }.onFailure { err ->
                if (err is ApiHttpException && err.statusCode == 503) {
                    _scanStorageStatus.value = CloudScanStatus(ok = true, enabled = false)
                } else {
                    showToast(err.message ?: "Cloud scan backup failed (kept locally)")
                }
            }
        }
    }

    fun syncScanImageFromCloud(scan: BodyScanRecord) {
        val session = _authSession.value ?: run {
            showToast("Sign in to PyIntel to load cloud scans")
            return
        }
        viewModelScope.launch {
            val result = VitalisApiClient.fetchCloudScanImage(
                baseUrl = session.serverUrl,
                token = session.token,
                scanId = scan.id,
            ).getOrElse { err ->
                showToast(err.message ?: "Could not load scan from R2")
                return@launch
            }

            val isEncrypted = result.encrypted || scan.cloudEncrypted || ScanCrypto.isVtlsEnvelope(result.bytes)
            val plainBytes: ByteArray = if (isEncrypted) {
                val pass = e2eePassphrase
                if (pass.isNullOrEmpty()) {
                    showToast("Unlock E2EE passphrase to decrypt this scan")
                    return@launch
                }
                val decResult = runCatching {
                    withContext(Dispatchers.Default) {
                        ScanCrypto.decrypt(result.bytes, pass)
                    }
                }
                decResult.getOrElse { err ->
                    showToast(err.message ?: "Wrong passphrase or corrupted E2EE scan")
                    return@launch
                }
            } else {
                result.bytes
            }

            val resolvedMime = result.origMime ?: scan.imageMime ?: "image/webp"
            val fileName = runCatching {
                repository.saveScanBytes(plainBytes, resolvedMime)
            }.getOrElse {
                showToast("Failed to cache downloaded scan")
                return@launch
            }

            updateProfile(
                { current ->
                    current.copy(
                        scans = current.scans.map { s ->
                            if (s.id == scan.id) {
                                s.copy(
                                    imageFileName = fileName,
                                    cloudStored = true,
                                    cloudEncrypted = isEncrypted,
                                    cutoutRemoved = s.cutoutRemoved || result.cutout,
                                    imageMime = resolvedMime,
                                )
                            } else {
                                s
                            }
                        },
                    )
                },
                "Loaded scan from R2",
                syncToCloud = false,
            )
        }
    }

    fun deleteScan(scan: BodyScanRecord) {
        val session = _authSession.value
        viewModelScope.launch {
            repository.deleteScanImage(scan.imageFileName)
            updateProfile(
                {
                    it.copy(
                        scans = it.scans.filterNot { s -> s.id == scan.id },
                        deletedIds = it.deletedIds.copy(
                            scans = (it.deletedIds.scans + scan.id).distinct(),
                        ),
                    )
                },
                if (scan.cloudStored && session != null) "Scan deleted locally & from R2" else "Scan deleted from device",
            )
            if (scan.cloudStored && session != null) {
                VitalisApiClient.deleteCloudScanImage(
                    baseUrl = session.serverUrl,
                    token = session.token,
                    scanId = scan.id,
                )
            }
        }
    }

    suspend fun loadScanBitmap(fileName: String): Bitmap? = repository.loadScanBitmap(fileName)

    suspend fun loadScanThumbnail(fileName: String, maxPx: Int = 220): Bitmap? =
        repository.loadScanThumbnail(fileName, maxPx)

    fun updateCalibration(patch: ScanCalibration) {
        val today = LocalDate.now().toString()
        updateProfile(
            { current ->
                current.copy(
                    calibration = current.calibration.copy(
                        chestFactor = patch.chestFactor ?: current.calibration.chestFactor,
                        waistFactor = patch.waistFactor ?: current.calibration.waistFactor,
                        hipFactor = patch.hipFactor ?: current.calibration.hipFactor,
                        updatedAt = today,
                    ),
                )
            },
            "Saved personal calibration",
        )
    }

    fun resetCalibration() {
        updateProfile({ it.copy(calibration = ScanCalibration()) }, "Calibration reset")
    }

    fun addGoal(goal: GoalMilestone) {
        updateProfile({ it.copy(goals = it.goals + goal) }, "Added goal · ${goal.title}")
    }

    fun updateGoal(goal: GoalMilestone) {
        updateProfile(
            { it.copy(goals = it.goals.map { g -> if (g.id == goal.id) goal else g }) },
            "Goal updated",
        )
    }

    fun updateGoalCurrent(id: String, currentValue: Double) {
        updateProfile(
            { it.copy(goals = it.goals.map { g -> if (g.id == id) g.copy(currentValue = currentValue) else g }) },
            "Goal updated",
        )
    }

    fun deleteGoal(id: String) {
        updateProfile(
            {
                it.copy(
                    goals = it.goals.filterNot { g -> g.id == id },
                    deletedIds = it.deletedIds.copy(
                        goals = (it.deletedIds.goals + id).distinct(),
                    ),
                )
            },
            "Goal removed",
        )
    }

    fun toggleHabit(date: String, habitKey: String) {
        updateProfile({ current ->
            val existing = current.habits.find { it.date == date } ?: HabitDayLog(date = date)
            val updated = when (habitKey) {
                "weighedIn" -> existing.copy(weighedIn = !existing.weighedIn)
                "trained" -> existing.copy(trained = !existing.trained)
                "scanned" -> existing.copy(scanned = !existing.scanned)
                "hydrated" -> existing.copy(hydrated = !existing.hydrated)
                "stepsHit" -> existing.copy(stepsHit = !existing.stepsHit)
                else -> existing
            }
            val list = (current.habits.filterNot { it.date == date } + updated).sortedBy { it.date }
            current.copy(habits = list)
        })
    }

    fun addFoodEntry(
        date: String,
        meal: String,
        name: String,
        calories: Double,
        proteinG: Double,
        carbsG: Double,
        fatG: Double,
        fiberG: Double? = null,
        sodiumMg: Double? = null,
        dairyTagged: Boolean? = null,
        templateId: String? = null,
        source: String? = null,
    ) {
        val cleanName = name.trim()
        if (cleanName.isEmpty() || calories < 0.0) return
        val nowIso = Instant.now().toString()
        val entry = cc.pyintel.vitalis.domain.FoodEntry(
            id = UUID.randomUUID().toString(),
            date = date,
            meal = meal,
            name = cleanName,
            calories = round(calories * 10.0) / 10.0,
            proteinG = round(proteinG.coerceAtLeast(0.0) * 10.0) / 10.0,
            carbsG = round(carbsG.coerceAtLeast(0.0) * 10.0) / 10.0,
            fatG = round(fatG.coerceAtLeast(0.0) * 10.0) / 10.0,
            fiberG = fiberG?.let { round(it.coerceAtLeast(0.0) * 10.0) / 10.0 },
            sodiumMg = sodiumMg?.let { round(it.coerceAtLeast(0.0)) },
            dairyTagged = dairyTagged,
            templateId = templateId,
            loggedAt = nowIso,
            source = source,
        )
        updateProfile(
            { current ->
                val curNut = current.nutrition ?: cc.pyintel.vitalis.domain.NutritionProfileState()
                current.copy(
                    nutrition = curNut.copy(
                        entries = curNut.entries + entry,
                        updatedAt = nowIso,
                    ),
                )
            },
            "Logged $cleanName",
        )
    }

    fun updateTrainingPlan(plan: TrainingPlanConfig?) {
        val nowIso = Instant.now().toString()
        val next = plan?.copy(updatedAt = nowIso)
        updateProfile(
            { it.copy(trainingPlan = next) },
            if (next != null) "Saved training plan · ${next.name}" else "Training plan cleared",
        )
    }

    fun updateCyclePlan(plan: CyclePlanConfig?) {
        val nowIso = Instant.now().toString()
        val next = plan?.copy(updatedAt = nowIso)
        updateProfile(
            { it.copy(cyclePlan = next) },
            if (next != null) "Saved cycle plan" else "Cycle plan cleared",
        )
    }

    fun updateMealTemplates(templates: List<MealTemplate>) {
        val nowIso = Instant.now().toString()
        updateProfile(
            { current ->
                val curNut = current.nutrition ?: cc.pyintel.vitalis.domain.NutritionProfileState()
                current.copy(
                    nutrition = curNut.copy(
                        templates = templates,
                        updatedAt = nowIso,
                    ),
                )
            },
            "Saved ${templates.size} meal template(s)",
        )
    }

    fun logMealTemplate(
        template: MealTemplate,
        dateIso: String = LocalDate.now().toString(),
    ) {
        addFoodEntry(
            date = dateIso,
            meal = template.slot,
            name = template.name,
            calories = template.calories,
            proteinG = template.proteinG,
            carbsG = template.carbsG,
            fatG = template.fatG,
            fiberG = template.fiberG,
            sodiumMg = template.sodiumMg,
            dairyTagged = template.dairyTagged,
            templateId = template.id,
            source = "template",
        )
    }

    fun startWorkoutFromTemplate(
        day: TrainingRoutineDay,
        dateIso: String = LocalDate.now().toString(),
    ) {
        startWorkoutFromExercises(
            exercises = day.exercises,
            label = day.label,
            dateIso = dateIso,
        )
    }

    fun startWorkoutFromExercises(
        exercises: List<TrainingExercise>,
        label: String,
        dateIso: String = LocalDate.now().toString(),
    ) {
        if (exercises.isEmpty()) {
            showToast("No exercises in $label to log")
            return
        }
        val additions = exercises.map { ex ->
            val reps = Regex("^(\\d+)").find(ex.repRange.trim())?.groupValues?.get(1)?.toIntOrNull() ?: 8
            WorkoutSetEntry(
                id = UUID.randomUUID().toString(),
                recordedAt = dateIso,
                exercise = ex.name,
                zone = ex.zone,
                weightKg = (ex.defaultWeightKg ?: 0.0).coerceAtLeast(0.0),
                reps = reps.coerceAtLeast(1),
                sets = ex.targetSets.coerceAtLeast(1),
                notes = "$label · ${ex.rirTarget}",
            )
        }
        updateProfile(
            { current ->
                current.copy(
                    workouts = (current.workouts + additions).sortedBy { it.recordedAt },
                )
            },
            "Logged ${additions.size} exercises from $label",
        )
    }

    fun deleteFoodEntry(id: String) {
        val nowIso = Instant.now().toString()
        updateProfile(
            { current ->
                val curNut = current.nutrition ?: return@updateProfile current
                val deleted = (current.deletedIds.nutritionEntries + id).distinct().sorted()
                current.copy(
                    nutrition = curNut.copy(
                        entries = curNut.entries.filterNot { it.id == id },
                        updatedAt = nowIso,
                    ),
                    deletedIds = current.deletedIds.copy(nutritionEntries = deleted),
                )
            },
            "Removed food entry",
        )
    }

    fun quickAddWater(litersDelta: Double) {
        val nowIso = Instant.now().toString()
        updateProfile(
            { current ->
                val next = round(((current.regional.hydrationLiters ?: 0.0) + litersDelta) * 100.0) / 100.0
                current.copy(
                    regional = current.regional.copy(
                        hydrationLiters = next,
                        updatedAt = nowIso,
                    ),
                    regionalHistory = current.regionalHistory + RegionalBiometricsEntry(
                        id = UUID.randomUUID().toString(),
                        recordedAt = nowIso,
                        source = "Quick Log Water",
                        values = RegionalBiometrics(hydrationLiters = next),
                    ),
                )
            },
            if (litersDelta < 0.24) "Added 8 oz water" else "Added 250 ml water",
        )
    }

    fun syncFromHealthConnect() {
        viewModelScope.launch {
            val ctx = getApplication<Application>().applicationContext
            val snap = HealthConnectManager.readLatestSnapshot(ctx)
            if (snap == null) {
                showToast("Health Connect unavailable on this device")
                return@launch
            }
            val today = LocalDate.now().toString()
            var imported = 0
            val currentHeight = snap.heightCm ?: _profile.value.heightCm
            val weightDate = snap.weightDate ?: today

            if (snap.weightKg != null && currentHeight != null && currentHeight > 0.0) {
                val roundedWt = round(snap.weightKg * 100.0) / 100.0
                val alreadyExists = _profile.value.measurements.any { m ->
                    m.recordedAt == weightDate &&
                        abs(m.weightKg - roundedWt) < 0.05 &&
                        (m.notes == HEALTH_CONNECT_NOTE || m.restingHrBpm == snap.restingHrBpm)
                }
                if (!alreadyExists) {
                    addMeasurement(
                        recordedAt = weightDate,
                        weightKg = roundedWt,
                        heightCm = currentHeight,
                        restingHrBpm = snap.restingHrBpm,
                        bodyFatPct = snap.bodyFatPct,
                        systolicBp = snap.systolicBp,
                        diastolicBp = snap.diastolicBp,
                        notes = HEALTH_CONNECT_NOTE,
                        writeToHealthConnect = false,
                    )
                    imported += 1
                }
            }

            val latestRegDate = listOfNotNull(
                snap.bpDate,
                snap.bodyFatDate,
                snap.sleepDate,
                if (snap.todaySteps != null) today else null,
            ).maxOrNull()
            if (snap.todaySteps != null || snap.bodyFatPct != null || snap.systolicBp != null || snap.diastolicBp != null || snap.sleepHours != null || snap.sleepHistory.isNotEmpty()) {
                val reg = _profile.value.regional
                val existingSleepByDate = _profile.value.regionalHistory
                    .filter { it.values.sleepHours != null }
                    .associate { it.recordedAt.take(10) to it.values.sleepHours }
                val newSleepEntries = snap.sleepHistory.filter { (date, hrs) ->
                    existingSleepByDate[date] != hrs
                }
                val changed = (snap.todaySteps != null && snap.todaySteps != reg.dailySteps) ||
                    (snap.bodyFatPct != null && snap.bodyFatPct != reg.bodyFatPct) ||
                    (snap.systolicBp != null && snap.systolicBp != reg.systolicBp) ||
                    (snap.diastolicBp != null && snap.diastolicBp != reg.diastolicBp) ||
                    (snap.sleepHours != null && snap.sleepHours != reg.sleepHours) ||
                    newSleepEntries.isNotEmpty()
                if (changed) {
                    val delta = RegionalBiometrics(
                        dailySteps = snap.todaySteps.takeIf { it != null && it != reg.dailySteps },
                        bodyFatPct = snap.bodyFatPct.takeIf { it != null && it != reg.bodyFatPct },
                        systolicBp = snap.systolicBp.takeIf { it != null && it != reg.systolicBp },
                        diastolicBp = snap.diastolicBp.takeIf { it != null && it != reg.diastolicBp },
                    )
                    updateProfile(
                        { current ->
                            val additions = mutableListOf<RegionalBiometricsEntry>()
                            if (delta.hasAnyMetric()) {
                                additions += RegionalBiometricsEntry(
                                    id = UUID.randomUUID().toString(),
                                    recordedAt = latestRegDate ?: Instant.now().toString(),
                                    source = HEALTH_CONNECT_NOTE,
                                    values = delta,
                                )
                            }
                            newSleepEntries.forEach { (date, hrs) ->
                                additions += RegionalBiometricsEntry(
                                    id = UUID.randomUUID().toString(),
                                    recordedAt = date,
                                    source = HEALTH_CONNECT_NOTE,
                                    values = RegionalBiometrics(sleepHours = hrs),
                                )
                            }
                            current.copy(
                                regional = current.regional.copy(
                                    dailySteps = snap.todaySteps ?: current.regional.dailySteps,
                                    bodyFatPct = snap.bodyFatPct ?: current.regional.bodyFatPct,
                                    systolicBp = snap.systolicBp ?: current.regional.systolicBp,
                                    diastolicBp = snap.diastolicBp ?: current.regional.diastolicBp,
                                    sleepHours = snap.sleepHours ?: current.regional.sleepHours,
                                    updatedAt = latestRegDate ?: current.regional.updatedAt ?: today,
                                ),
                                regionalHistory = current.regionalHistory + additions,
                            )
                        },
                        "Health Connect synced",
                    )
                    imported += 1
                }
            }

            // Only write back when the corresponding READ permission was granted AND remote is absent or older.
            val latest = _profile.value.measurements.lastOrNull()
            val reg = _profile.value.regional
            val localDate = latest?.recordedAt ?: today
            val regDate = reg.updatedAt ?: today

            val canWriteWeight = HealthConnectManager.TYPE_WEIGHT in snap.grantedReadTypes &&
                latest != null &&
                (snap.weightKg == null || (snap.weightDate != null && localDate > snap.weightDate))
            val canWriteHeight = HealthConnectManager.TYPE_HEIGHT in snap.grantedReadTypes &&
                latest != null &&
                (snap.heightCm == null || (snap.heightDate != null && localDate > snap.heightDate))
            val canWriteBf = HealthConnectManager.TYPE_BODY_FAT in snap.grantedReadTypes &&
                (reg.bodyFatPct != null || latest?.bodyFatPct != null) &&
                (snap.bodyFatPct == null || (snap.bodyFatDate != null && regDate > snap.bodyFatDate))
            val canWriteRhr = HealthConnectManager.TYPE_RESTING_HEART_RATE in snap.grantedReadTypes &&
                latest?.restingHrBpm != null &&
                (snap.restingHrBpm == null || (snap.hrDate != null && localDate > snap.hrDate))
            val canWriteBp = HealthConnectManager.TYPE_BLOOD_PRESSURE in snap.grantedReadTypes &&
                reg.systolicBp != null && reg.diastolicBp != null &&
                (snap.systolicBp == null || (snap.bpDate != null && regDate > snap.bpDate))

            val pushed = runCatching {
                HealthConnectManager.writeVitals(
                    context = ctx,
                    recordedAt = if (canWriteWeight || canWriteHeight || canWriteRhr) localDate else regDate,
                    weightKg = if (canWriteWeight) latest?.weightKg else null,
                    heightCm = if (canWriteHeight) latest?.heightCm else null,
                    bodyFatPct = if (canWriteBf) (reg.bodyFatPct ?: latest?.bodyFatPct) else null,
                    restingHrBpm = if (canWriteRhr) latest?.restingHrBpm else null,
                    systolicBp = if (canWriteBp) reg.systolicBp else null,
                    diastolicBp = if (canWriteBp) reg.diastolicBp else null,
                    recordId = if (canWriteWeight) latest?.id else null,
                )
            }.getOrDefault(0)

            when {
                imported > 0 && pushed > 0 -> showToast("Synced with Health Connect (pushed $pushed)")
                imported == 0 && pushed > 0 -> showToast("Pushed $pushed vital(s) to Health Connect")
                imported > 0 -> showToast("Imported $imported update(s) from Health Connect")
                else -> showToast("Health Connect is already up to date")
            }
        }
    }

    /**
     * Clears device-local cache, encrypted profile, sync state, and private scan photos
     * WITHOUT pushing an empty profile to the cloud.
     */
    fun clearLocalCache() {
        pushJob?.cancel()
        pushJob = null
        cloudReady = false
        cloudVersion = null
        hasPendingLocalChanges = false
        lockE2eePassphrase(silent = true)
        val preservedTheme = _profile.value.themeMode
        viewModelScope.launch {
            repository.clearAll()
            _profile.value = VitalisProfile(themeMode = preservedTheme)
            _vaultUnlocked.value = true
            _lastSyncedAt.value = null
            _syncStatus.value = "idle"
            showToast("Local cache cleared")
        }
    }

    /**
     * Clears all local data; when [deleteCloud] is `true` and signed in, also pushes an empty
     * profile to Cloudflare D1.
     */
    fun clearAllData(deleteCloud: Boolean = false) {
        pushJob?.cancel()
        pushJob = null
        lockE2eePassphrase(silent = true)
        val session = _authSession.value
        val empty = VitalisProfile(
            themeMode = _profile.value.themeMode,
            updatedAt = Instant.now().toString(),
        )
        viewModelScope.launch {
            repository.clearAll()
            _profile.value = empty
            _vaultUnlocked.value = true
            if (deleteCloud && session != null) {
                syncMutex.withLock {
                    runCatching {
                        val res = VitalisApiClient.pushCloudProfile(
                            baseUrl = session.serverUrl,
                            token = session.token,
                            profile = empty,
                            baseVersion = cloudVersion,
                        )
                        if (res is PushProfileResult.Success) {
                            cloudVersion = res.version
                            _lastSyncedAt.value = res.updatedAt
                            hasPendingLocalChanges = false
                        }
                    }
                }
                showToast("All local and synced Vitalis data cleared")
            } else {
                cloudReady = false
                cloudVersion = null
                hasPendingLocalChanges = false
                showToast("All local Vitalis data cleared")
            }
        }
    }

    companion object {
        private const val RESUME_SYNC_DEBOUNCE_MS = 30_000L
        private const val HEALTH_CONNECT_NOTE = "Synced from Health Connect"
    }
}
