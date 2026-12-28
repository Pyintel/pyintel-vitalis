package cc.pyintel.vitalis.data

import cc.pyintel.vitalis.domain.BodyMeasurement
import cc.pyintel.vitalis.domain.BodyScanRecord
import cc.pyintel.vitalis.domain.CareFollowUp
import cc.pyintel.vitalis.domain.CareMedication
import cc.pyintel.vitalis.domain.CarePlanRecord
import cc.pyintel.vitalis.domain.CyclePlanConfig
import cc.pyintel.vitalis.domain.DeletedIds
import cc.pyintel.vitalis.domain.FoodEntry
import cc.pyintel.vitalis.domain.GoalMilestone
import cc.pyintel.vitalis.domain.HabitDayLog
import cc.pyintel.vitalis.domain.LabReportRecord
import cc.pyintel.vitalis.domain.MealTemplate
import cc.pyintel.vitalis.domain.NutritionProfileState
import cc.pyintel.vitalis.domain.RegionalBiometrics
import cc.pyintel.vitalis.domain.RegionalBiometricsEntry
import cc.pyintel.vitalis.domain.ScanCalibration
import cc.pyintel.vitalis.domain.TrainingPlanConfig
import cc.pyintel.vitalis.domain.VitalisMath
import cc.pyintel.vitalis.domain.VitalisProfile
import cc.pyintel.vitalis.domain.WorkoutSetEntry

/**
 * Pure deterministic entity-level profile merger matching Web `src/utils/profileMerge.ts`.
 * Safe to invoke directly from JVM unit tests.
 */
object ProfileMerger {

    fun merge(remote: VitalisProfile, local: VitalisProfile): VitalisProfile {
        val deletedMeasurements = (remote.deletedIds.measurements + local.deletedIds.measurements).toSet()
        val deletedWorkouts = (remote.deletedIds.workouts + local.deletedIds.workouts).toSet()
        val deletedScans = (remote.deletedIds.scans + local.deletedIds.scans).toSet()
        val deletedGoals = (remote.deletedIds.goals + local.deletedIds.goals).toSet()
        val deletedLabReports = (remote.deletedIds.labReports + local.deletedIds.labReports).toSet()
        val deletedRegionalHistory = (remote.deletedIds.regionalHistory + local.deletedIds.regionalHistory).toSet()
        val deletedNutritionEntries = (remote.deletedIds.nutritionEntries + local.deletedIds.nutritionEntries).toSet()
        val deletedCarePlans = (remote.deletedIds.carePlans + local.deletedIds.carePlans).toSet()

        val mergedDeleted = DeletedIds(
            measurements = deletedMeasurements.sorted(),
            workouts = deletedWorkouts.sorted(),
            scans = deletedScans.sorted(),
            goals = deletedGoals.sorted(),
            labReports = deletedLabReports.sorted(),
            regionalHistory = deletedRegionalHistory.sorted(),
            nutritionEntries = deletedNutritionEntries.sorted(),
            carePlans = deletedCarePlans.sorted(),
        )

        val localIsNewer = isNewerOrEqual(local.updatedAt, remote.updatedAt)

        val mergedMeasurements = mergeById(
            remote = remote.measurements,
            local = local.measurements,
            deleted = deletedMeasurements,
            idSelector = { it.id },
            localPreferred = localIsNewer,
        ).sortedBy { it.recordedAt }

        val mergedWorkouts = mergeById(
            remote = remote.workouts,
            local = local.workouts,
            deleted = deletedWorkouts,
            idSelector = { it.id },
            localPreferred = localIsNewer,
        ).sortedBy { it.recordedAt }

        val mergedScans = mergeScans(
            remote = remote.scans,
            local = local.scans,
            deleted = deletedScans,
            localPreferred = localIsNewer,
        ).sortedBy { it.recordedAt }

        val mergedGoals = mergeById(
            remote = remote.goals,
            local = local.goals,
            deleted = deletedGoals,
            idSelector = { it.id },
            localPreferred = localIsNewer,
        )

        val mergedLabReports = mergeLabReports(
            remote = remote.labReports,
            local = local.labReports,
            deleted = deletedLabReports,
        ).sortedBy { it.collectedAt }

        val mergedCarePlans = mergeCarePlans(
            remote = remote.carePlans,
            local = local.carePlans,
            deleted = deletedCarePlans,
            localPreferred = localIsNewer,
        ).sortedWith(compareBy({ it.messageDate }, { it.id }))

        val mergedHabits = mergeHabits(remote.habits, local.habits)
        val mergedRegional = mergeRegional(remote.regional, local.regional)
        val mergedRegionalHistory = mergeById(
            remote = remote.regionalHistory,
            local = local.regionalHistory,
            deleted = deletedRegionalHistory,
            idSelector = { it.id },
            localPreferred = localIsNewer,
        ).sortedWith(compareBy({ VitalisMath.parseEpochMillisOrNull(it.recordedAt) ?: 0L }, { it.recordedAt }, { it.id }))
        val mergedNutrition = mergeNutrition(
            remote = remote.nutrition,
            local = local.nutrition,
            deletedEntries = deletedNutritionEntries,
            fallbackLocalNewer = localIsNewer,
        )
        val mergedTrainingPlan = mergeVersionedObject(
            remoteVal = remote.trainingPlan,
            localVal = local.trainingPlan,
            remoteUpdatedAt = remote.trainingPlan?.updatedAt,
            localUpdatedAt = local.trainingPlan?.updatedAt,
            fallbackLocalNewer = localIsNewer,
        )
        val mergedCyclePlan = mergeVersionedObject(
            remoteVal = remote.cyclePlan,
            localVal = local.cyclePlan,
            remoteUpdatedAt = remote.cyclePlan?.updatedAt,
            localUpdatedAt = local.cyclePlan?.updatedAt,
            fallbackLocalNewer = localIsNewer,
        )
        val mergedCalibration = mergeCalibration(remote.calibration, local.calibration)

        val preferred = if (localIsNewer) local else remote
        val fallback = if (localIsNewer) remote else local

        val latestUpdatedAt = maxIso(remote.updatedAt, local.updatedAt)

        return VitalisProfile(
            unitSystem = preferred.unitSystem,
            // Device-local UI/security preferences always stay local.
            themeMode = local.themeMode,
            biometricLockEnabled = local.biometricLockEnabled,
            heightCm = preferred.heightCm ?: fallback.heightCm,
            targetWeightKg = preferred.targetWeightKg ?: fallback.targetWeightKg,
            ageYears = preferred.ageYears ?: fallback.ageYears,
            biologicalSex = preferred.biologicalSex ?: fallback.biologicalSex,
            activityMultiplier = preferred.activityMultiplier ?: fallback.activityMultiplier,
            privacyPinHash = preferred.privacyPinHash ?: fallback.privacyPinHash,
            measurements = mergedMeasurements,
            workouts = mergedWorkouts,
            regional = mergedRegional,
            regionalHistory = mergedRegionalHistory,
            nutrition = mergedNutrition,
            scans = mergedScans,
            goals = mergedGoals,
            labReports = mergedLabReports,
            carePlans = mergedCarePlans,
            trainingPlan = mergedTrainingPlan,
            cyclePlan = mergedCyclePlan,
            calibration = mergedCalibration,
            habits = mergedHabits,
            deletedIds = mergedDeleted,
            updatedAt = latestUpdatedAt,
            scanStorageMode = preferred.scanStorageMode,
            // Device-local ML engine selection stays local.
            scanBgModel = local.scanBgModel,
        )
    }

    private fun <T> mergeById(
        remote: List<T>,
        local: List<T>,
        deleted: Set<String>,
        idSelector: (T) -> String,
        localPreferred: Boolean,
    ): List<T> {
        val map = LinkedHashMap<String, T>()
        val first = if (localPreferred) remote else local
        val second = if (localPreferred) local else remote
        for (item in first) {
            val id = idSelector(item)
            if (id !in deleted) map[id] = item
        }
        for (item in second) {
            val id = idSelector(item)
            if (id !in deleted) map[id] = item
        }
        return map.values.toList()
    }

    private fun mergeScans(
        remote: List<BodyScanRecord>,
        local: List<BodyScanRecord>,
        deleted: Set<String>,
        localPreferred: Boolean,
    ): List<BodyScanRecord> {
        val localById = local.associateBy { it.id }
        val remoteById = remote.associateBy { it.id }
        val map = LinkedHashMap<String, BodyScanRecord>()
        val first = if (localPreferred) remote else local
        val second = if (localPreferred) local else remote
        for (scan in first) {
            if (scan.id in deleted) continue
            map[scan.id] = mergeScanRecord(scan, localById[scan.id], remoteById[scan.id])
        }
        for (scan in second) {
            if (scan.id in deleted) continue
            map[scan.id] = mergeScanRecord(scan, localById[scan.id], remoteById[scan.id])
        }
        return map.values.toList()
    }

    private fun mergeScanRecord(
        base: BodyScanRecord,
        local: BodyScanRecord?,
        remote: BodyScanRecord?,
    ): BodyScanRecord = base.copy(
        imageFileName = local?.imageFileName.orEmpty().ifBlank { base.imageFileName },
        cloudStored = base.cloudStored || (local?.cloudStored == true) || (remote?.cloudStored == true),
        cloudEncrypted = base.cloudEncrypted || (local?.cloudEncrypted == true) || (remote?.cloudEncrypted == true),
        cutoutRemoved = base.cutoutRemoved || (local?.cutoutRemoved == true) || (remote?.cutoutRemoved == true),
        imageMime = base.imageMime?.takeIf { it.isNotBlank() }
            ?: local?.imageMime?.takeIf { it.isNotBlank() }
            ?: remote?.imageMime?.takeIf { it.isNotBlank() },
    )

    private fun mergeLabReports(
        remote: List<LabReportRecord>,
        local: List<LabReportRecord>,
        deleted: Set<String>,
    ): List<LabReportRecord> {
        val byId = LinkedHashMap<String, LabReportRecord>()
        for (rep in remote + local) {
            if (rep.id in deleted) continue
            val prev = byId[rep.id]
            if (prev == null || isNewerOrEqual(rep.importedAt, prev.importedAt)) {
                byId[rep.id] = rep
            }
        }
        // Secondary dedupe by panelName + collectedAt + sourceFileName keeping newer importedAt.
        val bySignature = LinkedHashMap<String, LabReportRecord>()
        for (rep in byId.values) {
            val key = "${rep.panelName.trim().lowercase()}|${rep.collectedAt}|${rep.sourceFileName.trim().lowercase()}"
            val prev = bySignature[key]
            if (prev == null || isNewerOrEqual(rep.importedAt, prev.importedAt)) {
                bySignature[key] = rep
            }
        }
        return bySignature.values.toList()
    }

    private fun mergeCarePlans(
        remote: List<CarePlanRecord>,
        local: List<CarePlanRecord>,
        deleted: Set<String>,
        localPreferred: Boolean,
    ): List<CarePlanRecord> {
        val remoteById = remote.associateBy { it.id }
        val localById = local.associateBy { it.id }
        val ids = (remoteById.keys + localById.keys).toSet()
        val out = mutableListOf<CarePlanRecord>()
        for (id in ids) {
            if (id in deleted) continue
            val r = remoteById[id]
            val l = localById[id]
            if (r != null && l == null) {
                out.add(r)
                continue
            }
            if (l != null && r == null) {
                out.add(l)
                continue
            }
            if (r == null || l == null) continue

            val primary = if (localPreferred) l else r
            val secondary = if (localPreferred) r else l
            val secMedById = secondary.medications.associateBy { it.id }
            val meds: List<CareMedication> = primary.medications.map { pm ->
                val sm = secMedById[pm.id] ?: return@map pm
                pm.copy(takenDates = (pm.takenDates + sm.takenDates).distinct().sorted())
            }
            val secFuById = secondary.followUps.associateBy { it.id }
            val followUps: List<CareFollowUp> = primary.followUps.map { pf ->
                val sf = secFuById[pf.id] ?: return@map pf
                val cmp = when {
                    !pf.completedAt.isNullOrBlank() && !sf.completedAt.isNullOrBlank() -> pf.completedAt.compareTo(sf.completedAt)
                    !pf.completedAt.isNullOrBlank() -> 1
                    !sf.completedAt.isNullOrBlank() -> -1
                    else -> 0
                }
                when {
                    cmp < 0 -> pf.copy(completed = sf.completed, completedAt = sf.completedAt)
                    cmp == 0 && (pf.completed || sf.completed) -> pf.copy(completed = true, completedAt = pf.completedAt ?: sf.completedAt)
                    else -> pf
                }
            }
            out.add(primary.copy(medications = meds, followUps = followUps))
        }
        return out
    }

    private fun mergeHabits(
        remote: List<HabitDayLog>,
        local: List<HabitDayLog>,
    ): List<HabitDayLog> {
        val map = LinkedHashMap<String, HabitDayLog>()
        for (h in remote) {
            map[h.date] = h
        }
        for (h in local) {
            val prev = map[h.date]
            map[h.date] = if (prev == null) {
                h
            } else {
                HabitDayLog(
                    date = h.date,
                    weighedIn = prev.weighedIn || h.weighedIn,
                    trained = prev.trained || h.trained,
                    scanned = prev.scanned || h.scanned,
                    hydrated = prev.hydrated || h.hydrated,
                    stepsHit = prev.stepsHit || h.stepsHit,
                )
            }
        }
        return map.values.sortedBy { it.date }
    }

    private fun mergeNutrition(
        remote: NutritionProfileState?,
        local: NutritionProfileState?,
        deletedEntries: Set<String>,
        fallbackLocalNewer: Boolean,
    ): NutritionProfileState? {
        if (remote == null && local == null) return null
        val r = remote ?: NutritionProfileState()
        val l = local ?: NutritionProfileState()
        val localNewer = when {
            !l.updatedAt.isNullOrBlank() || !r.updatedAt.isNullOrBlank() ->
                isNewerOrEqual(l.updatedAt, r.updatedAt)
            else -> fallbackLocalNewer
        }
        val mergedConfig = if (localNewer) {
            l.config ?: r.config
        } else {
            r.config ?: l.config
        }
        val mergedEntries = mergeById(
            remote = r.entries,
            local = l.entries,
            deleted = deletedEntries,
            idSelector = { it.id },
            localPreferred = localNewer,
        ).sortedWith(compareBy({ it.date }, { it.id }))
        val mergedTemplates = mergeById(
            remote = r.templates,
            local = l.templates,
            deleted = emptySet(),
            idSelector = { it.id },
            localPreferred = localNewer,
        )
        return NutritionProfileState(
            config = mergedConfig,
            entries = mergedEntries,
            templates = mergedTemplates,
            updatedAt = maxIso(r.updatedAt, l.updatedAt),
        )
    }

    private fun <T> mergeVersionedObject(
        remoteVal: T?,
        localVal: T?,
        remoteUpdatedAt: String?,
        localUpdatedAt: String?,
        fallbackLocalNewer: Boolean,
    ): T? {
        if (remoteVal == null && localVal == null) return null
        if (remoteVal != null && localVal == null) return remoteVal
        if (remoteVal == null && localVal != null) return localVal
        val localWins = when {
            !localUpdatedAt.isNullOrBlank() || !remoteUpdatedAt.isNullOrBlank() ->
                isNewerOrEqual(localUpdatedAt, remoteUpdatedAt)
            else -> fallbackLocalNewer
        }
        return if (localWins) localVal else remoteVal
    }

    private fun mergeRegional(
        remote: RegionalBiometrics,
        local: RegionalBiometrics,
    ): RegionalBiometrics {
        val hasBothTimestamps = !local.updatedAt.isNullOrBlank() && !remote.updatedAt.isNullOrBlank()
        val localStrictlyNewer = hasBothTimestamps && local.updatedAt!! > remote.updatedAt!!
        val remoteStrictlyNewer = hasBothTimestamps && remote.updatedAt!! > local.updatedAt!!
        if (localStrictlyNewer) return local
        if (remoteStrictlyNewer) return remote

        val localNewer = isNewerOrEqual(local.updatedAt, remote.updatedAt)
        val p = if (localNewer) local else remote
        val f = if (localNewer) remote else local
        return RegionalBiometrics(
            updatedAt = maxIso(remote.updatedAt, local.updatedAt),
            neckCm = p.neckCm ?: f.neckCm,
            sleepHours = p.sleepHours ?: f.sleepHours,
            hrvMs = p.hrvMs ?: f.hrvMs,
            hydrationLiters = p.hydrationLiters ?: f.hydrationLiters,
            chestCm = p.chestCm ?: f.chestCm,
            chestBreadthCm = p.chestBreadthCm ?: f.chestBreadthCm,
            shoulderCm = p.shoulderCm ?: f.shoulderCm,
            systolicBp = p.systolicBp ?: f.systolicBp,
            diastolicBp = p.diastolicBp ?: f.diastolicBp,
            spo2Pct = p.spo2Pct ?: f.spo2Pct,
            respirationBpm = p.respirationBpm ?: f.respirationBpm,
            hipsCm = p.hipsCm ?: f.hipsCm,
            bodyFatPct = p.bodyFatPct ?: f.bodyFatPct,
            bicepRightCm = p.bicepRightCm ?: f.bicepRightCm,
            bicepLeftCm = p.bicepLeftCm ?: f.bicepLeftCm,
            forearmCm = p.forearmCm ?: f.forearmCm,
            gripStrengthKg = p.gripStrengthKg ?: f.gripStrengthKg,
            thighCm = p.thighCm ?: f.thighCm,
            calfCm = p.calfCm ?: f.calfCm,
            dailySteps = p.dailySteps ?: f.dailySteps,
        )
    }

    private fun mergeCalibration(
        remote: ScanCalibration,
        local: ScanCalibration,
    ): ScanCalibration {
        val hasBothTimestamps = !local.updatedAt.isNullOrBlank() && !remote.updatedAt.isNullOrBlank()
        if (hasBothTimestamps && local.updatedAt!! > remote.updatedAt!!) return local
        if (hasBothTimestamps && remote.updatedAt!! > local.updatedAt!!) return remote

        val localNewer = isNewerOrEqual(local.updatedAt, remote.updatedAt)
        val p = if (localNewer) local else remote
        val f = if (localNewer) remote else local
        return ScanCalibration(
            chestFactor = p.chestFactor ?: f.chestFactor,
            waistFactor = p.waistFactor ?: f.waistFactor,
            hipFactor = p.hipFactor ?: f.hipFactor,
            updatedAt = maxIso(remote.updatedAt, local.updatedAt),
        )
    }

    internal fun isNewerOrEqual(candidate: String?, baseline: String?): Boolean {
        val c = candidate?.takeIf { it.isNotBlank() }
        val b = baseline?.takeIf { it.isNotBlank() }
        if (c == null && b == null) return true
        if (c == null) return false
        if (b == null) return true
        return c >= b
    }

    internal fun maxIso(a: String?, b: String?): String? {
        val ca = a?.takeIf { it.isNotBlank() }
        val cb = b?.takeIf { it.isNotBlank() }
        return when {
            ca == null -> cb
            cb == null -> ca
            ca >= cb -> ca
            else -> cb
        }
    }
}
