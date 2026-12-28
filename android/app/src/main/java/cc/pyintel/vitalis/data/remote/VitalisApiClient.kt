package cc.pyintel.vitalis.data.remote

import cc.pyintel.vitalis.BuildConfig
import cc.pyintel.vitalis.domain.BodyMeasurement
import cc.pyintel.vitalis.domain.BodyScanRecord
import cc.pyintel.vitalis.domain.BodyZone
import cc.pyintel.vitalis.domain.CareFollowUp
import cc.pyintel.vitalis.domain.CareLabMention
import cc.pyintel.vitalis.domain.CareMedication
import cc.pyintel.vitalis.domain.CarePlanRecord
import cc.pyintel.vitalis.domain.CycleCheckpoint
import cc.pyintel.vitalis.domain.CyclePlanConfig
import cc.pyintel.vitalis.domain.DeletedIds
import cc.pyintel.vitalis.domain.FoodEntry
import cc.pyintel.vitalis.domain.GoalMetric
import cc.pyintel.vitalis.domain.GoalMilestone
import cc.pyintel.vitalis.domain.HabitDayLog
import cc.pyintel.vitalis.domain.LabMarkerResult
import cc.pyintel.vitalis.domain.LabReportRecord
import cc.pyintel.vitalis.domain.MealTemplate
import cc.pyintel.vitalis.domain.NutritionConfig
import cc.pyintel.vitalis.domain.NutritionProfileState
import cc.pyintel.vitalis.domain.NutritionTargets
import cc.pyintel.vitalis.domain.RegionalBiometrics
import cc.pyintel.vitalis.domain.RegionalBiometricsEntry
import cc.pyintel.vitalis.domain.ScanAngle
import cc.pyintel.vitalis.domain.ScanBgModel
import cc.pyintel.vitalis.domain.ScanCalibration
import cc.pyintel.vitalis.domain.ScanStorageMode
import cc.pyintel.vitalis.domain.StepRampPhase
import cc.pyintel.vitalis.domain.TrainingExercise
import cc.pyintel.vitalis.domain.TrainingPlanConfig
import cc.pyintel.vitalis.domain.TrainingRoutineDay
import cc.pyintel.vitalis.domain.UnitSystem
import cc.pyintel.vitalis.domain.VitalisMath
import cc.pyintel.vitalis.domain.VitalisProfile
import cc.pyintel.vitalis.domain.WorkoutSetEntry
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonObjectBuilder
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import java.io.BufferedReader
import java.io.ByteArrayOutputStream
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL

data class RemoteAuthUser(
    val sub: String,
    val name: String? = null,
    val email: String? = null,
    val authMethod: String? = null,
)

data class AuthMeResponse(
    val authenticated: Boolean,
    val user: RemoteAuthUser? = null,
    val issuer: String? = null,
    val oidcConfigured: Boolean = false,
)

data class AuthResult(
    val ok: Boolean,
    val sessionToken: String? = null,
    val user: RemoteAuthUser? = null,
    val error: String? = null,
)

data class CloudProfileResponse(
    val exists: Boolean,
    val profile: VitalisProfile? = null,
    val updatedAt: String? = null,
    val version: Int? = null,
)

data class CloudScanStatus(
    val ok: Boolean,
    val enabled: Boolean,
    val provider: String = "cloudflare_r2",
    val modes: List<String> = emptyList(),
)

data class CloudScanImageResult(
    val bytes: ByteArray,
    val contentType: String,
    val encrypted: Boolean,
    val origMime: String? = null,
    val cutout: Boolean = false,
)

sealed interface PushProfileResult {
    data class Success(
        val updatedAt: String? = null,
        val version: Int? = null,
    ) : PushProfileResult

    data class Conflict(
        val updatedAt: String? = null,
        val version: Int? = null,
        val profile: VitalisProfile? = null,
        val message: String = "Profile version conflict",
    ) : PushProfileResult
}

class ApiHttpException(val statusCode: Int, message: String) : Exception(message)

object VitalisApiClient {
    const val DEFAULT_CLOUD_API_URL = "https://vitalis.pyintel.cc"

    private const val CONNECT_TIMEOUT_MS = 12_000
    private const val READ_TIMEOUT_MS = 15_000
    private const val SCAN_READ_TIMEOUT_MS = 20_000
    private const val MAX_SCAN_IMAGE_BYTES = 2 * 1024 * 1024
    private const val PRIMARY_HOST = "vitalis.pyintel.cc"
    private val SCAN_ID_REGEX = Regex("^[A-Za-z0-9_-]{1,80}$")
    private val ALLOWED_SCAN_MIMES = setOf("image/webp", "image/png", "image/jpeg")

    private val DEBUG_LOCAL_HOSTS = setOf("localhost", "127.0.0.1", "10.0.2.2")

    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
    }

    /**
     * Validates a candidate server URL against transport & host security policy:
     * - Release builds (`allowDebugHosts = false`) require `https://` and host matching
     *   `vitalis.pyintel.cc` or `*.pyintel.cc`.
     * - Debug builds (`allowDebugHosts = true`) additionally permit `http(s)://localhost`,
     *   `127.0.0.1`, `10.0.2.2`, and custom HTTPS hosts for local testing.
     */
    fun validateBaseUrl(
        raw: String?,
        allowDebugHosts: Boolean = BuildConfig.DEBUG,
    ): Result<String> {
        val trimmed = raw?.trim().orEmpty()
        if (trimmed.isEmpty()) return Result.success(DEFAULT_CLOUD_API_URL)
        val cleaned = trimmed.trimEnd('/')
        val uri = runCatching { URI(cleaned) }.getOrNull()
            ?: return Result.failure(IllegalArgumentException("Invalid server URL."))
        val scheme = uri.scheme?.lowercase().orEmpty()
        val host = uri.host?.lowercase().orEmpty()
        if (host.isBlank()) {
            return Result.failure(IllegalArgumentException("Server URL must include a valid host."))
        }
        val isLocalDebugHost = host in DEBUG_LOCAL_HOSTS
        val isPyIntelHost = host == PRIMARY_HOST || host.endsWith(".pyintel.cc")

        if (allowDebugHosts) {
            val schemeAllowed = scheme == "https" || (scheme == "http" && isLocalDebugHost)
            if (!schemeAllowed) {
                return Result.failure(
                    IllegalArgumentException("Server URL must use HTTPS (HTTP is allowed only for localhost/10.0.2.2 in debug builds)."),
                )
            }
        } else {
            if (scheme != "https") {
                return Result.failure(IllegalArgumentException("Server URL must use HTTPS."))
            }
            if (!isPyIntelHost) {
                return Result.failure(
                    IllegalArgumentException("Server host must be vitalis.pyintel.cc or a *.pyintel.cc subdomain."),
                )
            }
        }
        if (uri.userInfo != null) {
            return Result.failure(IllegalArgumentException("Server URL must not contain embedded credentials."))
        }
        return Result.success(cleaned)
    }

    fun isAllowedServerUrl(
        raw: String?,
        allowDebugHosts: Boolean = BuildConfig.DEBUG,
    ): Boolean = validateBaseUrl(raw, allowDebugHosts).isSuccess

    fun normalizeBaseUrl(
        raw: String?,
        allowDebugHosts: Boolean = BuildConfig.DEBUG,
    ): String = validateBaseUrl(raw, allowDebugHosts).getOrElse { DEFAULT_CLOUD_API_URL }

    fun extractHost(raw: String?): String? = runCatching {
        URI(raw?.trim().orEmpty()).host?.lowercase()?.takeIf { it.isNotBlank() }
    }.getOrNull()

    suspend fun fetchAuthMe(baseUrl: String, token: String? = null): AuthMeResponse =
        withContext(Dispatchers.IO) {
            val base = validateBaseUrl(baseUrl).getOrThrow()
            val response = executeRequest(
                method = "GET",
                url = "$base/api/auth/me",
                token = token,
            )
            if (response.statusCode !in 200..299) {
                return@withContext AuthMeResponse(authenticated = false)
            }
            val obj = parseObject(response.body) ?: return@withContext AuthMeResponse(authenticated = false)
            AuthMeResponse(
                authenticated = obj.boolean("authenticated") == true,
                user = obj.objectOrNull("user")?.let(::parseAuthUser),
                issuer = obj.string("issuer"),
                oidcConfigured = obj.boolean("oidcConfigured") == true,
            )
        }

    suspend fun loginWithCredentials(
        baseUrl: String,
        username: String,
        password: String,
        totp: String = "",
    ): AuthResult = withContext(Dispatchers.IO) {
        val base = validateBaseUrl(baseUrl).getOrThrow()
        val payload = buildJsonObject {
            put("username", username.trim())
            put("password", password)
            if (totp.trim().isNotEmpty()) put("totp", totp.trim())
        }.toString()
        val response = executeRequest(
            method = "POST",
            url = "$base/api/auth/login",
            body = payload,
        )
        parseAuthResult(response, "HTTP ${response.statusCode} from Vitalis auth API.")
    }

    suspend fun fetchOidcAuthUrl(baseUrl: String): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            val base = validateBaseUrl(baseUrl).getOrThrow()
            val response = executeRequest(
                method = "GET",
                url = "$base/api/auth/url?platform=android",
            )
            val obj = parseObject(response.body)
            val authUrl = obj?.string("url")
            if (response.statusCode !in 200..299 || authUrl.isNullOrBlank()) {
                val err = obj?.string("error") ?: "OIDC SSO is not configured yet on pyintel-vitalis."
                throw ApiHttpException(response.statusCode, err)
            }
            authUrl
        }
    }

    suspend fun createTokenSession(
        baseUrl: String,
        token: String,
    ): AuthResult = withContext(Dispatchers.IO) {
        val base = validateBaseUrl(baseUrl).getOrThrow()
        val payload = buildJsonObject {
            put("token", token.trim())
        }.toString()
        val response = executeRequest(
            method = "POST",
            url = "$base/api/auth/token-session",
            body = payload,
        )
        parseAuthResult(response, "Could not verify token with auth.pyintel.cc.")
    }

    suspend fun exchangeOAuthCode(
        baseUrl: String,
        code: String,
    ): AuthResult = withContext(Dispatchers.IO) {
        val base = validateBaseUrl(baseUrl).getOrThrow()
        val payload = buildJsonObject {
            put("exchangeCode", code.trim())
        }.toString()
        val response = executeRequest(
            method = "POST",
            url = "$base/api/auth/exchange",
            body = payload,
        )
        parseAuthResult(response, "OAuth exchange failed.")
    }

    suspend fun logoutSession(baseUrl: String, token: String): Unit =
        withContext(Dispatchers.IO) {
            runCatching {
                val base = validateBaseUrl(baseUrl).getOrThrow()
                executeRequest(
                    method = "POST",
                    url = "$base/api/auth/logout",
                    token = token,
                    body = "{}",
                )
            }
        }

    suspend fun fetchCloudProfile(baseUrl: String, token: String): CloudProfileResponse =
        withContext(Dispatchers.IO) {
            val base = validateBaseUrl(baseUrl).getOrThrow()
            val response = executeRequest(
                method = "GET",
                url = "$base/api/profile",
                token = token,
            )
            if (response.statusCode !in 200..299) {
                val err = parseObject(response.body)?.string("error")
                throw ApiHttpException(
                    response.statusCode,
                    err ?: "Cloud pull failed (HTTP ${response.statusCode})",
                )
            }
            val obj = parseObject(response.body)
                ?: throw ApiHttpException(response.statusCode, "Invalid cloud profile response")
            val exists = obj.boolean("exists") == true
            val profileObj = obj.objectOrNull("profile")
            CloudProfileResponse(
                exists = exists,
                profile = if (exists && profileObj != null) decodeProfile(profileObj) else null,
                updatedAt = obj.string("updatedAt"),
                version = obj.int("version"),
            )
        }

    suspend fun pushCloudProfile(
        baseUrl: String,
        token: String,
        profile: VitalisProfile,
        baseVersion: Int? = null,
    ): PushProfileResult = withContext(Dispatchers.IO) {
        val base = validateBaseUrl(baseUrl).getOrThrow()
        val payload = encodeProfileForCloud(profile).toString()
        val extraHeaders = if (baseVersion != null) {
            mapOf("X-Base-Version" to baseVersion.toString())
        } else {
            emptyMap()
        }
        val response = executeRequest(
            method = "PUT",
            url = "$base/api/profile",
            token = token,
            body = payload,
            headers = extraHeaders,
        )
        val obj = parseObject(response.body)
        if (response.statusCode == 409) {
            val remoteObj = obj?.objectOrNull("profile")
            return@withContext PushProfileResult.Conflict(
                updatedAt = obj?.string("updatedAt"),
                version = obj?.int("version"),
                profile = remoteObj?.let(::decodeProfile),
                message = obj?.string("error") ?: "Profile version conflict",
            )
        }
        if (response.statusCode !in 200..299) {
            val err = obj?.string("error")
            throw ApiHttpException(
                response.statusCode,
                err ?: "Cloud push failed (HTTP ${response.statusCode})",
            )
        }
        PushProfileResult.Success(
            updatedAt = obj?.string("updatedAt"),
            version = obj?.int("version"),
        )
    }

    suspend fun fetchCloudScanStatus(
        baseUrl: String,
        token: String? = null,
    ): CloudScanStatus = withContext(Dispatchers.IO) {
        runCatching {
            val base = validateBaseUrl(baseUrl).getOrThrow()
            val response = executeRequest(
                method = "GET",
                url = "$base/api/scans/status",
                token = token,
            )
            if (response.statusCode !in 200..299) {
                return@runCatching CloudScanStatus(ok = false, enabled = false)
            }
            val obj = parseObject(response.body)
                ?: return@runCatching CloudScanStatus(ok = false, enabled = false)
            CloudScanStatus(
                ok = obj.boolean("ok") == true,
                enabled = obj.boolean("enabled") == true,
                provider = obj.string("provider") ?: "cloudflare_r2",
                modes = obj.stringList("modes"),
            )
        }.getOrElse {
            CloudScanStatus(ok = false, enabled = false)
        }
    }

    suspend fun uploadCloudScanImage(
        baseUrl: String,
        token: String,
        scanId: String,
        bytes: ByteArray,
        contentType: String,
        encrypted: Boolean,
        origMime: String?,
        cutout: Boolean,
    ): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            require(SCAN_ID_REGEX.matches(scanId)) { "Invalid scan ID." }
            require(bytes.isNotEmpty() && bytes.size <= MAX_SCAN_IMAGE_BYTES) {
                "Scan image exceeds 2 MB cloud upload limit."
            }
            val base = validateBaseUrl(baseUrl).getOrThrow()
            val normalizedOrigMime = origMime?.lowercase()?.takeIf { it in ALLOWED_SCAN_MIMES }
            val conn = (URL("$base/api/scans/$scanId/image").openConnection() as HttpURLConnection).apply {
                requestMethod = "PUT"
                connectTimeout = CONNECT_TIMEOUT_MS
                readTimeout = SCAN_READ_TIMEOUT_MS
                useCaches = false
                instanceFollowRedirects = false
                doOutput = true
                setRequestProperty("Accept", "application/json")
                setRequestProperty("Content-Type", contentType)
                setRequestProperty("X-Vitalis-E2EE", if (encrypted) "1" else "0")
                setRequestProperty("X-Vitalis-Cutout", if (cutout) "1" else "0")
                if (normalizedOrigMime != null) {
                    setRequestProperty("X-Vitalis-Mime", normalizedOrigMime)
                }
                applyAuthHeader(token)
            }
            try {
                conn.outputStream.use { out ->
                    out.write(bytes)
                    out.flush()
                }
                val code = conn.responseCode
                if (code !in 200..299) {
                    val errText = conn.errorStream?.bufferedReader(Charsets.UTF_8)
                        ?.use(BufferedReader::readText).orEmpty()
                    val msg = parseObject(errText)?.string("error")
                        ?: "Cloud scan upload failed (HTTP $code)"
                    throw ApiHttpException(code, msg)
                }
            } finally {
                conn.disconnect()
            }
        }
    }

    suspend fun fetchCloudScanImage(
        baseUrl: String,
        token: String,
        scanId: String,
    ): Result<CloudScanImageResult> = withContext(Dispatchers.IO) {
        runCatching {
            require(SCAN_ID_REGEX.matches(scanId)) { "Invalid scan ID." }
            val base = validateBaseUrl(baseUrl).getOrThrow()
            val conn = (URL("$base/api/scans/$scanId/image").openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = CONNECT_TIMEOUT_MS
                readTimeout = SCAN_READ_TIMEOUT_MS
                useCaches = false
                instanceFollowRedirects = false
                setRequestProperty("Accept", "*/*")
                applyAuthHeader(token)
            }
            try {
                val code = conn.responseCode
                if (code !in 200..299) {
                    val errText = conn.errorStream?.bufferedReader(Charsets.UTF_8)
                        ?.use(BufferedReader::readText).orEmpty()
                    val msg = parseObject(errText)?.string("error")
                        ?: "Cloud scan download failed (HTTP $code)"
                    throw ApiHttpException(code, msg)
                }
                val buffer = ByteArrayOutputStream()
                conn.inputStream.use { input ->
                    val chunk = ByteArray(16 * 1024)
                    var total = 0
                    while (true) {
                        val read = input.read(chunk)
                        if (read == -1) break
                        total += read
                        if (total > MAX_SCAN_IMAGE_BYTES + 1024) {
                            throw ApiHttpException(413, "Cloud scan image exceeded maximum allowed size.")
                        }
                        buffer.write(chunk, 0, read)
                    }
                }
                val encrypted = conn.getHeaderField("X-Vitalis-E2EE") == "1"
                val cutout = conn.getHeaderField("X-Vitalis-Cutout") == "1"
                val origMime = conn.getHeaderField("X-Vitalis-Mime")
                    ?.lowercase()?.takeIf { it in ALLOWED_SCAN_MIMES }
                val contentType = conn.getHeaderField("Content-Type") ?: "application/octet-stream"
                CloudScanImageResult(
                    bytes = buffer.toByteArray(),
                    contentType = contentType,
                    encrypted = encrypted,
                    origMime = origMime,
                    cutout = cutout,
                )
            } finally {
                conn.disconnect()
            }
        }
    }

    suspend fun deleteCloudScanImage(
        baseUrl: String,
        token: String,
        scanId: String,
    ): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            require(SCAN_ID_REGEX.matches(scanId)) { "Invalid scan ID." }
            val base = validateBaseUrl(baseUrl).getOrThrow()
            val response = executeRequest(
                method = "DELETE",
                url = "$base/api/scans/$scanId/image",
                token = token,
            )
            if (response.statusCode !in 200..299) {
                val msg = parseObject(response.body)?.string("error")
                    ?: "Cloud scan delete failed (HTTP ${response.statusCode})"
                throw ApiHttpException(response.statusCode, msg)
            }
        }
    }

    /**
     * Encodes [VitalisProfile] into the shared web JSON schema while strictly omitting
     * all scan image bytes, local file paths, and data URLs.
     */
    internal fun encodeProfileForCloud(profile: VitalisProfile): JsonObject = buildJsonObject {
        put(
            "unitSystem",
            when (profile.unitSystem) {
                UnitSystem.METRIC -> "metric"
                UnitSystem.IMPERIAL -> "imperial"
            },
        )
        put("heightCm", profile.heightCm?.let(::JsonPrimitive) ?: JsonNull)
        put("targetWeightKg", profile.targetWeightKg?.let(::JsonPrimitive) ?: JsonNull)
        putOptionalInt("ageYears", profile.ageYears)
        putOptionalString("biologicalSex", profile.biologicalSex)
        putOptionalDouble("activityMultiplier", profile.activityMultiplier)
        putOptionalString("privacyPinHash", profile.privacyPinHash)
        putOptionalString("updatedAt", profile.updatedAt)
        put("scanStorageMode", profile.scanStorageMode.toWireValue())
        put("scanBgModel", profile.scanBgModel.toWireValue())

        put(
            "measurements",
            buildJsonArray {
                profile.measurements.forEach { m ->
                    add(
                        buildJsonObject {
                            put("id", m.id)
                            put("recordedAt", m.recordedAt)
                            put("weightKg", m.weightKg)
                            put("heightCm", m.heightCm)
                            put("bmi", m.bmi)
                            putOptionalInt("restingHrBpm", m.restingHrBpm)
                            putOptionalDouble("waistCm", m.waistCm)
                            putOptionalDouble("bodyFatPct", m.bodyFatPct)
                            putOptionalString("notes", m.notes)
                        },
                    )
                }
            },
        )

        put(
            "workouts",
            buildJsonArray {
                profile.workouts.forEach { w ->
                    add(
                        buildJsonObject {
                            put("id", w.id)
                            put("recordedAt", w.recordedAt)
                            put("exercise", w.exercise)
                            put("zone", w.zone.toWireValue())
                            put("weightKg", w.weightKg)
                            put("reps", w.reps)
                            put("sets", w.sets)
                            putOptionalDouble("rpe", w.rpe)
                            putOptionalString("notes", w.notes)
                        },
                    )
                }
            },
        )

        put(
            "regional",
            buildJsonObject {
                putRegionalFields(profile.regional, includeUpdatedAt = true)
            },
        )

        put(
            "regionalHistory",
            buildJsonArray {
                profile.regionalHistory.forEach { entry ->
                    add(
                        buildJsonObject {
                            put("id", entry.id)
                            put("recordedAt", entry.recordedAt)
                            putOptionalString("source", entry.source)
                            put(
                                "values",
                                buildJsonObject {
                                    putRegionalFields(entry.values, includeUpdatedAt = false)
                                },
                            )
                        },
                    )
                }
            },
        )

        profile.nutrition?.let { nut ->
            put(
                "nutrition",
                buildJsonObject {
                    val cfg = nut.config
                    if (cfg != null) {
                        put(
                            "config",
                            buildJsonObject {
                                put("schemaVersion", cfg.schemaVersion)
                                put("goal", cfg.goal)
                                putOptionalString("dietStyle", cfg.dietStyle)
                                if (cfg.restrictions.isNotEmpty()) {
                                    putStringList("restrictions", cfg.restrictions)
                                }
                                put(
                                    "targets",
                                    buildJsonObject {
                                        put("calories", cfg.targets.calories)
                                        putOptionalDouble("proteinG", cfg.targets.proteinG)
                                        putOptionalDouble("carbsG", cfg.targets.carbsG)
                                        putOptionalDouble("fatG", cfg.targets.fatG)
                                        putOptionalDouble("fiberG", cfg.targets.fiberG)
                                        putOptionalDouble("waterMl", cfg.targets.waterMl)
                                        if (cfg.targets.custom.isNotEmpty()) {
                                            put(
                                                "custom",
                                                buildJsonObject {
                                                    cfg.targets.custom.forEach { (k, v) ->
                                                        if (v.isFinite()) put(k, v)
                                                    }
                                                },
                                            )
                                        }
                                    },
                                )
                                putStringList("meals", cfg.meals)
                                putOptionalString("notes", cfg.notes)
                            },
                        )
                    } else {
                        put("config", JsonNull)
                    }
                    put(
                        "entries",
                        buildJsonArray {
                            nut.entries.forEach { e ->
                                add(
                                    buildJsonObject {
                                        put("id", e.id)
                                        put("date", e.date)
                                        put("meal", e.meal)
                                        put("name", e.name)
                                        put("calories", e.calories)
                                        put("proteinG", e.proteinG)
                                        put("carbsG", e.carbsG)
                                        put("fatG", e.fatG)
                                        putOptionalDouble("fiberG", e.fiberG)
                                        putOptionalDouble("sodiumMg", e.sodiumMg)
                                        if (e.dairyTagged != null) put("dairyTagged", e.dairyTagged)
                                        putOptionalString("templateId", e.templateId)
                                        putOptionalString("loggedAt", e.loggedAt)
                                        if (e.missing.isNotEmpty()) putStringList("missing", e.missing)
                                        putOptionalString("source", e.source)
                                    },
                                )
                            }
                        },
                    )
                    if (nut.templates.isNotEmpty()) {
                        put(
                            "templates",
                            buildJsonArray {
                                nut.templates.forEach { t ->
                                    add(
                                        buildJsonObject {
                                            put("id", t.id)
                                            put("slot", t.slot)
                                            put("name", t.name)
                                            put("calories", t.calories)
                                            put("proteinG", t.proteinG)
                                            put("carbsG", t.carbsG)
                                            put("fatG", t.fatG)
                                            put("fiberG", t.fiberG)
                                            put("sodiumMg", t.sodiumMg)
                                            if (t.dairyTagged != null) put("dairyTagged", t.dairyTagged)
                                            if (t.ironFriendly != null) put("ironFriendly", t.ironFriendly)
                                            if (t.items.isNotEmpty()) putStringList("items", t.items)
                                            putOptionalString("notes", t.notes)
                                        },
                                    )
                                }
                            },
                        )
                    }
                    putOptionalString("updatedAt", nut.updatedAt)
                },
            )
        }

        // Scans metadata ONLY — never include imageDataUrl, image bytes, or local paths.
        put(
            "scans",
            buildJsonArray {
                profile.scans.forEach { s ->
                    add(
                        buildJsonObject {
                            put("id", s.id)
                            put("recordedAt", s.recordedAt)
                            put("angle", s.angle.toWireValue())
                            putOptionalDouble("weightKg", s.weightKg)
                            putOptionalDouble("waistCm", s.waistCm)
                            putOptionalDouble("chestCm", s.chestCm)
                            putOptionalDouble("hipsCm", s.hipsCm)
                            putOptionalDouble("bodyFatPct", s.bodyFatPct)
                            putOptionalString("notes", s.notes)
                            if (s.cloudStored) put("cloudStored", true)
                            if (s.cloudEncrypted) put("cloudEncrypted", true)
                            if (s.cutoutRemoved) put("cutoutRemoved", true)
                            putOptionalString("imageMime", s.imageMime)
                        },
                    )
                }
            },
        )

        put(
            "goals",
            buildJsonArray {
                profile.goals.forEach { g ->
                    add(
                        buildJsonObject {
                            put("id", g.id)
                            put("title", g.title)
                            put("metric", g.metric.toWireValue())
                            putOptionalDouble("startValue", g.startValue)
                            putOptionalDouble("currentValue", g.currentValue)
                            put("targetValue", g.targetValue)
                            put("unit", g.unit)
                            putOptionalString("targetDate", g.targetDate)
                            putOptionalString("notes", g.notes)
                        },
                    )
                }
            },
        )

        put(
            "calibration",
            buildJsonObject {
                val c = profile.calibration
                putOptionalDouble("chestFactor", c.chestFactor)
                putOptionalDouble("waistFactor", c.waistFactor)
                putOptionalDouble("hipFactor", c.hipFactor)
                putOptionalString("updatedAt", c.updatedAt)
            },
        )

        put(
            "habits",
            buildJsonArray {
                profile.habits.forEach { h ->
                    add(
                        buildJsonObject {
                            put("date", h.date)
                            put("weighedIn", h.weighedIn)
                            put("trained", h.trained)
                            put("scanned", h.scanned)
                            put("hydrated", h.hydrated)
                            put("stepsHit", h.stepsHit)
                        },
                    )
                }
            },
        )

        put(
            "labReports",
            buildJsonArray {
                profile.labReports.forEach { r ->
                    add(
                        buildJsonObject {
                            put("id", r.id)
                            put("panelName", r.panelName)
                            put("collectedAt", r.collectedAt)
                            put("sourceFileName", r.sourceFileName)
                            putOptionalString("provider", r.provider)
                            putOptionalString("labName", r.labName)
                            putOptionalString("specimen", r.specimen)
                            putOptionalString("status", r.status)
                            if (r.dateEstimated) put("dateEstimated", true)
                            put("importedAt", r.importedAt)
                            put(
                                "markers",
                                buildJsonArray {
                                    r.markers.forEach { m ->
                                        add(
                                            buildJsonObject {
                                                put("id", m.id)
                                                put("name", m.name)
                                                put("canonicalKey", m.canonicalKey)
                                                put("category", m.category)
                                                put("value", m.value?.let(::JsonPrimitive) ?: JsonNull)
                                                putOptionalString("valueText", m.valueText)
                                                putOptionalString("qualifier", m.qualifier)
                                                put("unit", m.unit)
                                                putOptionalDouble("refLow", m.refLow)
                                                putOptionalDouble("refHigh", m.refHigh)
                                                putOptionalString("refText", m.refText)
                                                put("flag", m.flag)
                                                putOptionalString("loincCode", m.loincCode)
                                                put("panelName", m.panelName)
                                                put("collectedAt", m.collectedAt)
                                                putOptionalString("notes", m.notes)
                                            },
                                        )
                                    }
                                },
                            )
                        },
                    )
                }
            },
        )

        put(
            "carePlans",
            buildJsonArray {
                profile.carePlans.forEach { p ->
                    add(
                        buildJsonObject {
                            put("id", p.id)
                            put("sourceTitle", p.sourceTitle)
                            putOptionalString("provider", p.provider)
                            put("messageDate", p.messageDate)
                            put("importedAt", p.importedAt)
                            putOptionalString("summary", p.summary)
                            putOptionalString("dietNotes", p.dietNotes)
                            put(
                                "medications",
                                buildJsonArray {
                                    p.medications.forEach { m ->
                                        add(
                                            buildJsonObject {
                                                put("id", m.id)
                                                put("name", m.name)
                                                put("dose", m.dose)
                                                put("frequency", m.frequency)
                                                putOptionalString("frequencyLabel", m.frequencyLabel)
                                                putOptionalString("durationText", m.durationText)
                                                putOptionalString("endDate", m.endDate)
                                                putOptionalString("instructions", m.instructions)
                                                putOptionalString("interactions", m.interactions)
                                                putOptionalString("stepDownPlan", m.stepDownPlan)
                                                if (m.takenDates.isNotEmpty()) {
                                                    putStringList("takenDates", m.takenDates)
                                                }
                                            },
                                        )
                                    }
                                },
                            )
                            put(
                                "followUps",
                                buildJsonArray {
                                    p.followUps.forEach { f ->
                                        add(
                                            buildJsonObject {
                                                put("id", f.id)
                                                put("title", f.title)
                                                putOptionalString("dueDate", f.dueDate)
                                                putOptionalString("timeframeText", f.timeframeText)
                                                put("category", f.category)
                                                putOptionalString("notes", f.notes)
                                                put("completed", f.completed)
                                                putOptionalString("completedAt", f.completedAt)
                                            },
                                        )
                                    }
                                },
                            )
                            put(
                                "lifestyleGuidance",
                                buildJsonArray {
                                    p.lifestyleGuidance.forEach { add(JsonPrimitive(it)) }
                                },
                            )
                            if (p.labMentions.isNotEmpty()) {
                                put(
                                    "labMentions",
                                    buildJsonArray {
                                        p.labMentions.forEach { lm ->
                                            add(
                                                buildJsonObject {
                                                    put("name", lm.name)
                                                    putOptionalDouble("value", lm.value)
                                                    putOptionalString("valueText", lm.valueText)
                                                    putOptionalString("unit", lm.unit)
                                                    put("flag", lm.flag)
                                                    put("category", lm.category)
                                                    putOptionalString("note", lm.note)
                                                },
                                            )
                                        }
                                    },
                                )
                            }
                        },
                    )
                }
            },
        )

        profile.trainingPlan?.let { tp ->
            put(
                "trainingPlan",
                buildJsonObject {
                    put("id", tp.id)
                    put("name", tp.name)
                    put(
                        "weeklySchedule",
                        buildJsonArray {
                            tp.weeklySchedule.forEach { day ->
                                add(
                                    buildJsonObject {
                                        put("id", day.id)
                                        put("day", day.day)
                                        put("label", day.label)
                                        put("title", day.title)
                                        put("focus", day.focus)
                                        put("isTrainingDay", day.isTrainingDay)
                                        putOptionalInt("durationMinutes", day.durationMinutes)
                                        putOptionalString("notes", day.notes)
                                        put(
                                            "exercises",
                                            buildJsonArray {
                                                day.exercises.forEach { ex -> add(encodeTrainingExercise(ex)) }
                                            },
                                        )
                                    },
                                )
                            }
                        },
                    )
                    put(
                        "bodyweightBackup",
                        buildJsonArray {
                            tp.bodyweightBackup.forEach { ex -> add(encodeTrainingExercise(ex)) }
                        },
                    )
                    putOptionalString("notes", tp.notes)
                    putOptionalString("updatedAt", tp.updatedAt)
                },
            )
        }

        profile.cyclePlan?.let { cp ->
            put(
                "cyclePlan",
                buildJsonObject {
                    put("id", cp.id)
                    put("startDate", cp.startDate)
                    put("endDate", cp.endDate)
                    put("gymStartDate", cp.gymStartDate)
                    put("startWeightKg", cp.startWeightKg)
                    put("milestoneMinKg", cp.milestoneMinKg)
                    put("milestoneMaxKg", cp.milestoneMaxKg)
                    put("longTermGoalKg", cp.longTermGoalKg)
                    put("targetWeeklyLossPctMin", cp.targetWeeklyLossPctMin)
                    put("targetWeeklyLossPctMax", cp.targetWeeklyLossPctMax)
                    put(
                        "stepRampPhases",
                        buildJsonArray {
                            cp.stepRampPhases.forEach { p ->
                                add(
                                    buildJsonObject {
                                        put("id", p.id)
                                        put("label", p.label)
                                        put("startWeek", p.startWeek)
                                        put("endWeek", p.endWeek)
                                        put("minSteps", p.minSteps)
                                        put("maxSteps", p.maxSteps)
                                        putOptionalString("notes", p.notes)
                                    },
                                )
                            }
                        },
                    )
                    put("sodiumCapMg", cp.sodiumCapMg)
                    put(
                        "checkpoints",
                        buildJsonArray {
                            cp.checkpoints.forEach { c ->
                                add(
                                    buildJsonObject {
                                        put("id", c.id)
                                        put("title", c.title)
                                        put("dueDate", c.dueDate)
                                        put("category", c.category)
                                        putOptionalString("provider", c.provider)
                                        putOptionalString("notes", c.notes)
                                    },
                                )
                            }
                        },
                    )
                    putOptionalString("notes", cp.notes)
                    putOptionalString("updatedAt", cp.updatedAt)
                },
            )
        }

        val d = profile.deletedIds
        if (
            d.measurements.isNotEmpty() ||
            d.workouts.isNotEmpty() ||
            d.scans.isNotEmpty() ||
            d.goals.isNotEmpty() ||
            d.labReports.isNotEmpty() ||
            d.regionalHistory.isNotEmpty() ||
            d.nutritionEntries.isNotEmpty() ||
            d.carePlans.isNotEmpty()
        ) {
            put(
                "deletedIds",
                buildJsonObject {
                    putStringList("measurements", d.measurements)
                    putStringList("workouts", d.workouts)
                    putStringList("scans", d.scans)
                    putStringList("goals", d.goals)
                    putStringList("labReports", d.labReports)
                    putStringList("regionalHistory", d.regionalHistory)
                    putStringList("nutritionEntries", d.nutritionEntries)
                    putStringList("carePlans", d.carePlans)
                },
            )
        }
    }

    internal fun decodeProfile(obj: JsonObject): VitalisProfile {
        val unitSystem = when (obj.string("unitSystem")?.lowercase()) {
            "metric" -> UnitSystem.METRIC
            else -> UnitSystem.IMPERIAL
        }

        val measurements = obj.arrayOrNull("measurements")?.mapNotNull { el ->
            val m = el as? JsonObject ?: return@mapNotNull null
            val id = m.string("id") ?: return@mapNotNull null
            val recordedAt = m.string("recordedAt") ?: return@mapNotNull null
            val weightKg = m.double("weightKg") ?: return@mapNotNull null
            val heightCm = m.double("heightCm") ?: return@mapNotNull null
            val bmi = m.double("bmi") ?: return@mapNotNull null
            BodyMeasurement(
                id = id,
                recordedAt = recordedAt,
                weightKg = weightKg,
                heightCm = heightCm,
                bmi = bmi,
                restingHrBpm = m.int("restingHrBpm"),
                waistCm = m.double("waistCm"),
                bodyFatPct = m.double("bodyFatPct"),
                notes = m.string("notes"),
            )
        }?.sortedBy { it.recordedAt }.orEmpty()

        val workouts = obj.arrayOrNull("workouts")?.mapNotNull { el ->
            val w = el as? JsonObject ?: return@mapNotNull null
            val id = w.string("id") ?: return@mapNotNull null
            val recordedAt = w.string("recordedAt") ?: return@mapNotNull null
            val exercise = w.string("exercise") ?: return@mapNotNull null
            WorkoutSetEntry(
                id = id,
                recordedAt = recordedAt,
                exercise = exercise,
                zone = parseBodyZone(w.string("zone")),
                weightKg = w.double("weightKg") ?: 0.0,
                reps = w.int("reps") ?: 1,
                sets = w.int("sets") ?: 1,
                rpe = w.double("rpe"),
                notes = w.string("notes"),
            )
        }?.sortedBy { it.recordedAt }.orEmpty()

        val regionalObj = obj.objectOrNull("regional")
        val regional = if (regionalObj != null) {
            decodeRegionalBiometrics(regionalObj, includeUpdatedAt = true)
        } else {
            RegionalBiometrics()
        }

        val regionalHistory = obj.arrayOrNull("regionalHistory")?.mapNotNull { el ->
            val h = el as? JsonObject ?: return@mapNotNull null
            val id = h.string("id") ?: return@mapNotNull null
            val recordedAt = h.string("recordedAt") ?: return@mapNotNull null
            val valuesObj = h.objectOrNull("values") ?: return@mapNotNull null
            RegionalBiometricsEntry(
                id = id,
                recordedAt = recordedAt,
                source = h.string("source"),
                values = decodeRegionalBiometrics(valuesObj, includeUpdatedAt = false),
            )
        }?.sortedWith(
            compareBy({ VitalisMath.parseEpochMillisOrNull(it.recordedAt) ?: 0L }, { it.recordedAt }, { it.id }),
        ).orEmpty()

        val nutritionObj = obj.objectOrNull("nutrition")
        val nutrition = if (nutritionObj != null) {
            val configObj = nutritionObj.objectOrNull("config")
            val config = configObj?.let { c ->
                val targetsObj = c.objectOrNull("targets") ?: return@let null
                val calories = targetsObj.double("calories") ?: return@let null
                val customMap = LinkedHashMap<String, Double>()
                targetsObj.objectOrNull("custom")?.forEach { (k, v) ->
                    val dv = (v as? JsonPrimitive)?.takeIf { it !is JsonNull }?.doubleOrNull
                    if (dv != null && dv.isFinite()) customMap[k] = dv
                }
                NutritionConfig(
                    schemaVersion = c.int("schemaVersion") ?: 1,
                    goal = c.string("goal") ?: "maintenance",
                    dietStyle = c.string("dietStyle"),
                    restrictions = c.stringList("restrictions"),
                    targets = NutritionTargets(
                        calories = calories,
                        proteinG = targetsObj.double("proteinG"),
                        carbsG = targetsObj.double("carbsG"),
                        fatG = targetsObj.double("fatG"),
                        fiberG = targetsObj.double("fiberG"),
                        waterMl = targetsObj.double("waterMl"),
                        custom = customMap,
                    ),
                    meals = c.stringList("meals"),
                    notes = c.string("notes"),
                )
            }
            val entries = nutritionObj.arrayOrNull("entries")?.mapNotNull { el ->
                val e = el as? JsonObject ?: return@mapNotNull null
                val id = e.string("id") ?: return@mapNotNull null
                val date = e.string("date") ?: return@mapNotNull null
                val name = e.string("name") ?: return@mapNotNull null
                FoodEntry(
                    id = id,
                    date = date,
                    meal = e.string("meal") ?: "Other",
                    name = name,
                    calories = e.double("calories") ?: 0.0,
                    proteinG = e.double("proteinG") ?: 0.0,
                    carbsG = e.double("carbsG") ?: 0.0,
                    fatG = e.double("fatG") ?: 0.0,
                    fiberG = e.double("fiberG"),
                    sodiumMg = e.double("sodiumMg"),
                    dairyTagged = e.boolean("dairyTagged"),
                    templateId = e.string("templateId"),
                    loggedAt = e.string("loggedAt"),
                    missing = e.stringList("missing"),
                    source = e.string("source"),
                )
            }.orEmpty()
            val templates = nutritionObj.arrayOrNull("templates")?.mapNotNull { el ->
                val t = el as? JsonObject ?: return@mapNotNull null
                val id = t.string("id") ?: return@mapNotNull null
                val name = t.string("name") ?: return@mapNotNull null
                MealTemplate(
                    id = id,
                    slot = t.string("slot") ?: "Meal",
                    name = name,
                    calories = t.double("calories") ?: 0.0,
                    proteinG = t.double("proteinG") ?: 0.0,
                    carbsG = t.double("carbsG") ?: 0.0,
                    fatG = t.double("fatG") ?: 0.0,
                    fiberG = t.double("fiberG") ?: 0.0,
                    sodiumMg = t.double("sodiumMg") ?: 0.0,
                    dairyTagged = t.boolean("dairyTagged"),
                    ironFriendly = t.boolean("ironFriendly"),
                    items = t.stringList("items"),
                    notes = t.string("notes"),
                )
            }.orEmpty()
            NutritionProfileState(
                config = config,
                entries = entries,
                templates = templates,
                updatedAt = nutritionObj.string("updatedAt"),
            )
        } else {
            null
        }

        val scans = obj.arrayOrNull("scans")?.mapNotNull { el ->
            val s = el as? JsonObject ?: return@mapNotNull null
            val id = s.string("id") ?: return@mapNotNull null
            val recordedAt = s.string("recordedAt") ?: return@mapNotNull null
            BodyScanRecord(
                id = id,
                recordedAt = recordedAt,
                angle = parseScanAngle(s.string("angle")),
                imageFileName = "",
                weightKg = s.double("weightKg"),
                waistCm = s.double("waistCm"),
                chestCm = s.double("chestCm"),
                hipsCm = s.double("hipsCm"),
                bodyFatPct = s.double("bodyFatPct"),
                notes = s.string("notes"),
                cloudStored = s.boolean("cloudStored") == true,
                cloudEncrypted = s.boolean("cloudEncrypted") == true,
                cutoutRemoved = s.boolean("cutoutRemoved") == true,
                imageMime = s.string("imageMime"),
            )
        }?.sortedBy { it.recordedAt }.orEmpty()

        val goals = obj.arrayOrNull("goals")?.mapNotNull { el ->
            val g = el as? JsonObject ?: return@mapNotNull null
            val id = g.string("id") ?: return@mapNotNull null
            val title = g.string("title") ?: return@mapNotNull null
            val targetValue = g.double("targetValue") ?: return@mapNotNull null
            val unit = g.string("unit").orEmpty()
            GoalMilestone(
                id = id,
                title = title,
                metric = parseGoalMetric(g.string("metric")),
                startValue = g.double("startValue"),
                currentValue = g.double("currentValue"),
                targetValue = targetValue,
                unit = unit,
                targetDate = g.string("targetDate"),
                notes = g.string("notes"),
            )
        }.orEmpty()

        val calObj = obj.objectOrNull("calibration")
        val calibration = if (calObj != null) {
            ScanCalibration(
                chestFactor = calObj.double("chestFactor"),
                waistFactor = calObj.double("waistFactor"),
                hipFactor = calObj.double("hipFactor"),
                updatedAt = calObj.string("updatedAt"),
            )
        } else {
            ScanCalibration()
        }

        val habits = obj.arrayOrNull("habits")?.mapNotNull { el ->
            val h = el as? JsonObject ?: return@mapNotNull null
            val date = h.string("date") ?: return@mapNotNull null
            HabitDayLog(
                date = date,
                weighedIn = h.boolean("weighedIn") == true,
                trained = h.boolean("trained") == true,
                scanned = h.boolean("scanned") == true,
                hydrated = h.boolean("hydrated") == true,
                stepsHit = h.boolean("stepsHit") == true,
            )
        }.orEmpty()

        val labReports = obj.arrayOrNull("labReports")?.mapNotNull { el ->
            val r = el as? JsonObject ?: return@mapNotNull null
            val id = r.string("id") ?: return@mapNotNull null
            val panelName = r.string("panelName") ?: return@mapNotNull null
            val collectedAt = r.string("collectedAt") ?: return@mapNotNull null
            val markers = r.arrayOrNull("markers")?.mapNotNull { mel ->
                val m = mel as? JsonObject ?: return@mapNotNull null
                val mid = m.string("id") ?: return@mapNotNull null
                val name = m.string("name") ?: return@mapNotNull null
                val canonicalKey = m.string("canonicalKey") ?: return@mapNotNull null
                LabMarkerResult(
                    id = mid,
                    name = name,
                    canonicalKey = canonicalKey,
                    category = m.string("category") ?: "other",
                    value = m.double("value"),
                    valueText = m.string("valueText"),
                    qualifier = m.string("qualifier"),
                    unit = m.string("unit").orEmpty(),
                    refLow = m.double("refLow"),
                    refHigh = m.double("refHigh"),
                    refText = m.string("refText"),
                    flag = m.string("flag") ?: "unknown",
                    loincCode = m.string("loincCode"),
                    panelName = m.string("panelName") ?: panelName,
                    collectedAt = m.string("collectedAt") ?: collectedAt,
                    notes = m.string("notes"),
                )
            }.orEmpty()
            LabReportRecord(
                id = id,
                panelName = panelName,
                collectedAt = collectedAt,
                sourceFileName = r.string("sourceFileName").orEmpty(),
                provider = r.string("provider"),
                labName = r.string("labName"),
                specimen = r.string("specimen"),
                status = r.string("status"),
                dateEstimated = r.boolean("dateEstimated") == true,
                importedAt = r.string("importedAt").orEmpty(),
                markers = markers,
            )
        }?.sortedBy { it.collectedAt }.orEmpty()

        val carePlans = obj.arrayOrNull("carePlans")?.mapNotNull { el ->
            val p = el as? JsonObject ?: return@mapNotNull null
            val id = p.string("id") ?: return@mapNotNull null
            val sourceTitle = p.string("sourceTitle") ?: "Doctor Message & Care Plan"
            val messageDate = p.string("messageDate") ?: return@mapNotNull null
            val medications = p.arrayOrNull("medications")?.mapNotNull { mEl ->
                val m = mEl as? JsonObject ?: return@mapNotNull null
                val medId = m.string("id") ?: return@mapNotNull null
                val name = m.string("name") ?: return@mapNotNull null
                CareMedication(
                    id = medId,
                    name = name,
                    dose = m.string("dose") ?: "As directed",
                    frequency = m.string("frequency") ?: "daily",
                    frequencyLabel = m.string("frequencyLabel"),
                    durationText = m.string("durationText"),
                    endDate = m.string("endDate"),
                    instructions = m.string("instructions"),
                    interactions = m.string("interactions"),
                    stepDownPlan = m.string("stepDownPlan"),
                    takenDates = m.stringList("takenDates"),
                )
            }.orEmpty()
            val followUps = p.arrayOrNull("followUps")?.mapNotNull { fEl ->
                val f = fEl as? JsonObject ?: return@mapNotNull null
                val fuId = f.string("id") ?: return@mapNotNull null
                val title = f.string("title") ?: return@mapNotNull null
                CareFollowUp(
                    id = fuId,
                    title = title,
                    dueDate = f.string("dueDate"),
                    timeframeText = f.string("timeframeText"),
                    category = f.string("category") ?: "action",
                    notes = f.string("notes"),
                    completed = f.boolean("completed") == true,
                    completedAt = f.string("completedAt"),
                )
            }.orEmpty()
            val lifestyleGuidance = p.stringList("lifestyleGuidance")
            val labMentions = p.arrayOrNull("labMentions")?.mapNotNull { lEl ->
                val lm = lEl as? JsonObject ?: return@mapNotNull null
                val name = lm.string("name") ?: return@mapNotNull null
                CareLabMention(
                    name = name,
                    value = lm.double("value"),
                    valueText = lm.string("valueText"),
                    unit = lm.string("unit"),
                    flag = lm.string("flag") ?: "unknown",
                    category = lm.string("category") ?: "other",
                    note = lm.string("note"),
                )
            }.orEmpty()
            CarePlanRecord(
                id = id,
                sourceTitle = sourceTitle,
                provider = p.string("provider"),
                messageDate = messageDate,
                importedAt = p.string("importedAt").orEmpty(),
                summary = p.string("summary"),
                medications = medications,
                followUps = followUps,
                lifestyleGuidance = lifestyleGuidance,
                labMentions = labMentions,
                dietNotes = p.string("dietNotes"),
            )
        }?.sortedWith(compareBy({ it.messageDate }, { it.id })).orEmpty()

        val trainingPlan = obj.objectOrNull("trainingPlan")?.let { tp ->
            val id = tp.string("id") ?: "training-plan"
            val name = tp.string("name") ?: "Training Plan"
            val weeklySchedule = tp.arrayOrNull("weeklySchedule")?.mapNotNull { el ->
                val d = el as? JsonObject ?: return@mapNotNull null
                val dayId = d.string("id") ?: return@mapNotNull null
                val day = d.string("day") ?: return@mapNotNull null
                val exercises = d.arrayOrNull("exercises")?.mapNotNull { exEl ->
                    decodeTrainingExercise(exEl as? JsonObject)
                }.orEmpty()
                TrainingRoutineDay(
                    id = dayId,
                    day = day,
                    label = d.string("label") ?: day,
                    title = d.string("title") ?: day,
                    focus = d.string("focus").orEmpty(),
                    isTrainingDay = d.boolean("isTrainingDay") ?: exercises.isNotEmpty(),
                    durationMinutes = d.int("durationMinutes"),
                    notes = d.string("notes"),
                    exercises = exercises,
                )
            }.orEmpty()
            val bodyweightBackup = tp.arrayOrNull("bodyweightBackup")?.mapNotNull { exEl ->
                decodeTrainingExercise(exEl as? JsonObject)
            }.orEmpty()
            TrainingPlanConfig(
                id = id,
                name = name,
                weeklySchedule = weeklySchedule,
                bodyweightBackup = bodyweightBackup,
                notes = tp.string("notes"),
                updatedAt = tp.string("updatedAt"),
            )
        }

        val cyclePlan = obj.objectOrNull("cyclePlan")?.let { cp ->
            val startDate = cp.string("startDate") ?: return@let null
            val endDate = cp.string("endDate") ?: return@let null
            val phases = cp.arrayOrNull("stepRampPhases")?.mapNotNull { el ->
                val p = el as? JsonObject ?: return@mapNotNull null
                val pId = p.string("id") ?: return@mapNotNull null
                StepRampPhase(
                    id = pId,
                    label = p.string("label") ?: "",
                    startWeek = p.int("startWeek") ?: 1,
                    endWeek = p.int("endWeek") ?: 1,
                    minSteps = p.int("minSteps") ?: 6000,
                    maxSteps = p.int("maxSteps") ?: 6000,
                    notes = p.string("notes"),
                )
            }.orEmpty()
            val checkpoints = cp.arrayOrNull("checkpoints")?.mapNotNull { el ->
                val c = el as? JsonObject ?: return@mapNotNull null
                val cId = c.string("id") ?: return@mapNotNull null
                val title = c.string("title") ?: return@mapNotNull null
                val dueDate = c.string("dueDate") ?: return@mapNotNull null
                CycleCheckpoint(
                    id = cId,
                    title = title,
                    dueDate = dueDate,
                    category = c.string("category") ?: "milestone",
                    provider = c.string("provider"),
                    notes = c.string("notes"),
                )
            }.orEmpty()
            CyclePlanConfig(
                id = cp.string("id") ?: "cycle-plan",
                startDate = startDate,
                endDate = endDate,
                gymStartDate = cp.string("gymStartDate") ?: startDate,
                startWeightKg = cp.double("startWeightKg") ?: 0.0,
                milestoneMinKg = cp.double("milestoneMinKg") ?: 0.0,
                milestoneMaxKg = cp.double("milestoneMaxKg") ?: 0.0,
                longTermGoalKg = cp.double("longTermGoalKg") ?: 0.0,
                targetWeeklyLossPctMin = cp.double("targetWeeklyLossPctMin") ?: 0.5,
                targetWeeklyLossPctMax = cp.double("targetWeeklyLossPctMax") ?: 1.0,
                stepRampPhases = phases,
                sodiumCapMg = cp.int("sodiumCapMg") ?: 2000,
                checkpoints = checkpoints,
                notes = cp.string("notes"),
                updatedAt = cp.string("updatedAt"),
            )
        }

        val deletedObj = obj.objectOrNull("deletedIds")
        val deletedIds = if (deletedObj != null) {
            DeletedIds(
                measurements = deletedObj.stringList("measurements"),
                workouts = deletedObj.stringList("workouts"),
                scans = deletedObj.stringList("scans"),
                goals = deletedObj.stringList("goals"),
                labReports = deletedObj.stringList("labReports"),
                regionalHistory = deletedObj.stringList("regionalHistory"),
                nutritionEntries = deletedObj.stringList("nutritionEntries"),
                carePlans = deletedObj.stringList("carePlans"),
            )
        } else {
            DeletedIds()
        }

        val biologicalSex = obj.string("biologicalSex")?.lowercase()?.takeIf { it == "male" || it == "female" }

        return VitalisProfile(
            unitSystem = unitSystem,
            heightCm = obj.double("heightCm"),
            targetWeightKg = obj.double("targetWeightKg"),
            ageYears = obj.int("ageYears"),
            biologicalSex = biologicalSex,
            activityMultiplier = obj.double("activityMultiplier"),
            privacyPinHash = obj.string("privacyPinHash"),
            measurements = measurements,
            workouts = workouts,
            regional = regional,
            regionalHistory = regionalHistory,
            nutrition = nutrition,
            scans = scans,
            goals = goals,
            labReports = labReports,
            carePlans = carePlans,
            trainingPlan = trainingPlan,
            cyclePlan = cyclePlan,
            calibration = calibration,
            habits = habits,
            deletedIds = deletedIds,
            updatedAt = obj.string("updatedAt"),
            scanStorageMode = parseScanStorageMode(obj.string("scanStorageMode")),
            scanBgModel = parseScanBgModel(obj.string("scanBgModel")),
        )
    }

    private data class RawResponse(val statusCode: Int, val body: String)

    private fun executeRequest(
        method: String,
        url: String,
        token: String? = null,
        body: String? = null,
        headers: Map<String, String> = emptyMap(),
    ): RawResponse {
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = CONNECT_TIMEOUT_MS
            readTimeout = READ_TIMEOUT_MS
            useCaches = false
            instanceFollowRedirects = false
            setRequestProperty("Accept", "application/json")
            setRequestProperty("Content-Type", "application/json")
            if (!token.isNullOrBlank()) {
                applyAuthHeader(token)
            }
            headers.forEach { (k, v) -> setRequestProperty(k, v) }
            if (body != null) {
                doOutput = true
            }
        }

        return try {
            if (body != null) {
                OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { writer ->
                    writer.write(body)
                    writer.flush()
                }
            }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.bufferedReader(Charsets.UTF_8)?.use(BufferedReader::readText).orEmpty()
            RawResponse(statusCode = code, body = text)
        } finally {
            conn.disconnect()
        }
    }

    private fun parseAuthResult(response: RawResponse, fallbackError: String): AuthResult {
        val obj = parseObject(response.body)
        if (response.statusCode !in 200..299 || obj == null) {
            return AuthResult(ok = false, error = obj?.string("error") ?: fallbackError)
        }
        val ok = obj.boolean("ok") == true
        val sessionToken = obj.string("sessionToken")
        val user = obj.objectOrNull("user")?.let(::parseAuthUser)
        if (!ok || sessionToken.isNullOrBlank() || user == null) {
            return AuthResult(ok = false, error = obj.string("error") ?: fallbackError)
        }
        return AuthResult(ok = true, sessionToken = sessionToken, user = user)
    }

    private fun parseAuthUser(obj: JsonObject): RemoteAuthUser? {
        val sub = obj.string("sub")?.takeIf { it.isNotBlank() } ?: return null
        return RemoteAuthUser(
            sub = sub,
            name = obj.string("name"),
            email = obj.string("email"),
            authMethod = obj.string("authMethod"),
        )
    }

    private fun parseObject(raw: String): JsonObject? = runCatching {
        if (raw.isBlank()) null else json.parseToJsonElement(raw).jsonObject
    }.getOrNull()

    private fun HttpURLConnection.applyAuthHeader(token: String) {
        val trimmed = token.trim()
        if (trimmed.startsWith("pyk_live_")) {
            setRequestProperty("X-API-Key", trimmed)
        } else {
            setRequestProperty("Authorization", "Bearer $trimmed")
        }
    }

    private fun parseScanStorageMode(raw: String?): ScanStorageMode = when (raw?.lowercase()) {
        "local_only" -> ScanStorageMode.LOCAL_ONLY
        "e2ee_r2" -> ScanStorageMode.E2EE_R2
        else -> ScanStorageMode.PRIVATE_R2
    }

    private fun ScanStorageMode.toWireValue(): String = when (this) {
        ScanStorageMode.LOCAL_ONLY -> "local_only"
        ScanStorageMode.PRIVATE_R2 -> "private_r2"
        ScanStorageMode.E2EE_R2 -> "e2ee_r2"
    }

    private fun parseScanBgModel(raw: String?): ScanBgModel = when (raw?.lowercase()) {
        "tflite" -> ScanBgModel.TFLITE
        else -> ScanBgModel.PLAY_SERVICES
    }

    private fun ScanBgModel.toWireValue(): String = when (this) {
        ScanBgModel.PLAY_SERVICES -> "play_services"
        ScanBgModel.TFLITE -> "tflite"
    }

    private fun encodeTrainingExercise(ex: TrainingExercise): JsonObject = buildJsonObject {
        put("id", ex.id)
        put("name", ex.name)
        put("zone", ex.zone.toWireValue())
        put("targetSets", ex.targetSets)
        put("repRange", ex.repRange)
        put("restSeconds", ex.restSeconds)
        if (ex.substitutes.isNotEmpty()) putStringList("substitutes", ex.substitutes)
        put("formCues", ex.formCues)
        put("rirTarget", ex.rirTarget)
        putOptionalString("loadType", ex.loadType)
        putOptionalDouble("defaultWeightKg", ex.defaultWeightKg)
    }

    private fun decodeTrainingExercise(ex: JsonObject?): TrainingExercise? {
        if (ex == null) return null
        val id = ex.string("id") ?: return null
        val name = ex.string("name") ?: return null
        return TrainingExercise(
            id = id,
            name = name,
            zone = parseBodyZone(ex.string("zone")),
            targetSets = ex.int("targetSets") ?: 3,
            repRange = ex.string("repRange") ?: "8-12",
            restSeconds = ex.int("restSeconds") ?: 90,
            substitutes = ex.stringList("substitutes"),
            formCues = ex.string("formCues").orEmpty(),
            rirTarget = ex.string("rirTarget") ?: "1-2 RIR",
            loadType = ex.string("loadType"),
            defaultWeightKg = ex.double("defaultWeightKg"),
        )
    }

    private fun BodyZone.toWireValue(): String = when (this) {
        BodyZone.HEAD -> "head"
        BodyZone.CHEST -> "chest"
        BodyZone.CORE -> "core"
        BodyZone.ARMS -> "arms"
        BodyZone.LEGS -> "legs"
    }

    private fun parseBodyZone(raw: String?): BodyZone = when (raw?.lowercase()) {
        "head" -> BodyZone.HEAD
        "chest" -> BodyZone.CHEST
        "core" -> BodyZone.CORE
        "arms" -> BodyZone.ARMS
        "legs" -> BodyZone.LEGS
        else -> BodyZone.CORE
    }

    private fun ScanAngle.toWireValue(): String = when (this) {
        ScanAngle.FRONT -> "front"
        ScanAngle.SIDE -> "side"
        ScanAngle.BACK -> "back"
    }

    private fun parseScanAngle(raw: String?): ScanAngle = when (raw?.lowercase()) {
        "side" -> ScanAngle.SIDE
        "back" -> ScanAngle.BACK
        else -> ScanAngle.FRONT
    }

    private fun GoalMetric.toWireValue(): String = when (this) {
        GoalMetric.WEIGHT -> "weight"
        GoalMetric.WAIST -> "waist"
        GoalMetric.BODY_FAT -> "bodyFat"
        GoalMetric.STRENGTH -> "strength"
        GoalMetric.CUSTOM -> "custom"
    }

    private fun parseGoalMetric(raw: String?): GoalMetric = when (raw?.lowercase()) {
        "weight" -> GoalMetric.WEIGHT
        "waist" -> GoalMetric.WAIST
        "bodyfat", "body_fat" -> GoalMetric.BODY_FAT
        "strength" -> GoalMetric.STRENGTH
        else -> GoalMetric.CUSTOM
    }

    private fun JsonObjectBuilder.putRegionalFields(
        r: RegionalBiometrics,
        includeUpdatedAt: Boolean,
    ) {
        if (includeUpdatedAt) putOptionalString("updatedAt", r.updatedAt)
        // Head, Stature & Recovery
        putOptionalDouble("neckCm", r.neckCm)
        putOptionalDouble("sleepHours", r.sleepHours)
        putOptionalInt("hrvMs", r.hrvMs)
        putOptionalDouble("hydrationLiters", r.hydrationLiters)
        // Chest & Cardiopulmonary
        putOptionalDouble("chestCm", r.chestCm)
        putOptionalDouble("chestBreadthCm", r.chestBreadthCm)
        putOptionalDouble("shoulderCm", r.shoulderCm)
        putOptionalInt("systolicBp", r.systolicBp)
        putOptionalInt("diastolicBp", r.diastolicBp)
        putOptionalDouble("spo2Pct", r.spo2Pct)
        putOptionalDouble("respirationBpm", r.respirationBpm)
        // Core & Metabolic
        putOptionalDouble("hipsCm", r.hipsCm)
        putOptionalDouble("bodyFatPct", r.bodyFatPct)
        // Arms & Upper Frame
        putOptionalDouble("bicepRightCm", r.bicepRightCm)
        putOptionalDouble("bicepLeftCm", r.bicepLeftCm)
        putOptionalDouble("forearmCm", r.forearmCm)
        putOptionalDouble("gripStrengthKg", r.gripStrengthKg)
        // Legs & Lower Kinetic Chain
        putOptionalDouble("thighCm", r.thighCm)
        putOptionalDouble("calfCm", r.calfCm)
        putOptionalInt("dailySteps", r.dailySteps)
    }

    private fun decodeRegionalBiometrics(
        regionalObj: JsonObject,
        includeUpdatedAt: Boolean,
    ): RegionalBiometrics = RegionalBiometrics(
        updatedAt = if (includeUpdatedAt) regionalObj.string("updatedAt") else null,
        neckCm = regionalObj.double("neckCm"),
        sleepHours = regionalObj.double("sleepHours"),
        hrvMs = regionalObj.int("hrvMs"),
        hydrationLiters = regionalObj.double("hydrationLiters"),
        chestCm = regionalObj.double("chestCm"),
        chestBreadthCm = regionalObj.double("chestBreadthCm"),
        shoulderCm = regionalObj.double("shoulderCm"),
        systolicBp = regionalObj.int("systolicBp"),
        diastolicBp = regionalObj.int("diastolicBp"),
        spo2Pct = regionalObj.double("spo2Pct"),
        respirationBpm = regionalObj.double("respirationBpm"),
        hipsCm = regionalObj.double("hipsCm"),
        bodyFatPct = regionalObj.double("bodyFatPct"),
        bicepRightCm = regionalObj.double("bicepRightCm"),
        bicepLeftCm = regionalObj.double("bicepLeftCm"),
        forearmCm = regionalObj.double("forearmCm"),
        gripStrengthKg = regionalObj.double("gripStrengthKg"),
        thighCm = regionalObj.double("thighCm"),
        calfCm = regionalObj.double("calfCm"),
        dailySteps = regionalObj.int("dailySteps"),
    )

    private fun JsonObjectBuilder.putOptionalString(key: String, value: String?) {
        if (!value.isNullOrBlank()) put(key, value)
    }

    private fun JsonObjectBuilder.putOptionalDouble(key: String, value: Double?) {
        if (value != null && value.isFinite()) put(key, value)
    }

    private fun JsonObjectBuilder.putOptionalInt(key: String, value: Int?) {
        if (value != null) put(key, value)
    }

    private fun JsonObjectBuilder.putStringList(key: String, values: List<String>) {
        if (values.isNotEmpty()) {
            put(key, buildJsonArray { values.distinct().forEach { add(JsonPrimitive(it)) } })
        }
    }

    private fun JsonObject.string(key: String): String? =
        (this[key] as? JsonPrimitive)?.takeIf { it !is JsonNull }?.contentOrNull

    private fun JsonObject.double(key: String): Double? =
        (this[key] as? JsonPrimitive)?.takeIf { it !is JsonNull }?.doubleOrNull

    private fun JsonObject.int(key: String): Int? =
        (this[key] as? JsonPrimitive)?.takeIf { it !is JsonNull }?.intOrNull

    private fun JsonObject.boolean(key: String): Boolean? =
        (this[key] as? JsonPrimitive)?.takeIf { it !is JsonNull }?.booleanOrNull

    private fun JsonObject.objectOrNull(key: String): JsonObject? =
        this[key]?.takeIf { it is JsonObject }?.jsonObject

    private fun JsonObject.arrayOrNull(key: String): JsonArray? =
        this[key]?.takeIf { it is JsonArray }?.jsonArray

    private fun JsonObject.stringList(key: String): List<String> =
        arrayOrNull(key)?.mapNotNull { (it as? JsonPrimitive)?.contentOrNull?.takeIf(String::isNotBlank) }.orEmpty()
}
