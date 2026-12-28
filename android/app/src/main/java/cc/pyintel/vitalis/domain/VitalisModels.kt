package cc.pyintel.vitalis.domain

import kotlinx.serialization.Serializable

@Serializable
enum class UnitSystem { IMPERIAL, METRIC }

@Serializable
enum class ThemeMode { LIGHT, DARK, AUTO }

@Serializable
enum class ScanAngle { FRONT, SIDE, BACK }

@Serializable
enum class ScanStorageMode { LOCAL_ONLY, PRIVATE_R2, E2EE_R2 }

@Serializable
enum class ScanBgModel { PLAY_SERVICES, TFLITE }

@Serializable
enum class BodyZone { HEAD, CHEST, CORE, ARMS, LEGS }

@Serializable
enum class GoalMetric { WEIGHT, WAIST, BODY_FAT, STRENGTH, CUSTOM }

@Serializable
data class DeletedIds(
    val measurements: List<String> = emptyList(),
    val workouts: List<String> = emptyList(),
    val scans: List<String> = emptyList(),
    val goals: List<String> = emptyList(),
    val labReports: List<String> = emptyList(),
    val regionalHistory: List<String> = emptyList(),
    val nutritionEntries: List<String> = emptyList(),
    val carePlans: List<String> = emptyList(),
)

@Serializable
data class BodyMeasurement(
    val id: String,
    val recordedAt: String, // Local ISO date YYYY-MM-DD
    val weightKg: Double,
    val heightCm: Double,
    val bmi: Double,
    val restingHrBpm: Int? = null,
    val waistCm: Double? = null,
    val bodyFatPct: Double? = null,
    val notes: String? = null,
    val cloudStored: Boolean = false,
    val cloudEncrypted: Boolean = false,
    val cutoutRemoved: Boolean = false,
    val imageMime: String? = null,
)

@Serializable
data class RegionalBiometrics(
    val updatedAt: String? = null,
    // Head, Stature & Recovery
    val neckCm: Double? = null,
    val sleepHours: Double? = null,
    val hrvMs: Int? = null,
    val hydrationLiters: Double? = null,
    // Chest & Cardiopulmonary
    val chestCm: Double? = null,
    val chestBreadthCm: Double? = null,
    val shoulderCm: Double? = null,
    val systolicBp: Int? = null,
    val diastolicBp: Int? = null,
    val spo2Pct: Double? = null,
    val respirationBpm: Double? = null,
    // Core & Metabolic
    val hipsCm: Double? = null,
    val bodyFatPct: Double? = null,
    // Arms & Upper Frame
    val bicepRightCm: Double? = null,
    val bicepLeftCm: Double? = null,
    val forearmCm: Double? = null,
    val gripStrengthKg: Double? = null,
    // Legs & Lower Kinetic Chain
    val thighCm: Double? = null,
    val calfCm: Double? = null,
    val dailySteps: Int? = null,
)

@Serializable
data class RegionalBiometricsEntry(
    val id: String,
    val recordedAt: String, // Full ISO timestamp or YYYY-MM-DDTHH:mm
    val source: String? = null,
    val values: RegionalBiometrics,
)

@Serializable
data class NutritionTargets(
    val calories: Double,
    val proteinG: Double? = null,
    val carbsG: Double? = null,
    val fatG: Double? = null,
    val fiberG: Double? = null,
    val waterMl: Double? = null,
    val custom: Map<String, Double> = emptyMap(),
)

@Serializable
data class NutritionConfig(
    val schemaVersion: Int = 1,
    val goal: String,
    val dietStyle: String? = null,
    val restrictions: List<String> = emptyList(),
    val targets: NutritionTargets,
    val meals: List<String> = emptyList(),
    val notes: String? = null,
)

@Serializable
data class FoodEntry(
    val id: String,
    val date: String, // YYYY-MM-DD
    val meal: String,
    val name: String,
    val calories: Double,
    val proteinG: Double,
    val carbsG: Double,
    val fatG: Double,
    val fiberG: Double? = null,
    val sodiumMg: Double? = null,
    val dairyTagged: Boolean? = null,
    val templateId: String? = null,
    val loggedAt: String? = null,
    val missing: List<String> = emptyList(),
    val source: String? = null,
)

@Serializable
data class MealTemplate(
    val id: String,
    val slot: String,
    val name: String,
    val calories: Double,
    val proteinG: Double,
    val carbsG: Double,
    val fatG: Double,
    val fiberG: Double,
    val sodiumMg: Double,
    val dairyTagged: Boolean? = null,
    val ironFriendly: Boolean? = null,
    val items: List<String> = emptyList(),
    val notes: String? = null,
)

@Serializable
data class NutritionProfileState(
    val config: NutritionConfig? = null,
    val entries: List<FoodEntry> = emptyList(),
    val templates: List<MealTemplate> = emptyList(),
    val updatedAt: String? = null,
)

@Serializable
data class TrainingExercise(
    val id: String,
    val name: String,
    val zone: BodyZone,
    val targetSets: Int,
    val repRange: String,
    val restSeconds: Int,
    val substitutes: List<String> = emptyList(),
    val formCues: String = "",
    val rirTarget: String = "1-2 RIR",
    val loadType: String? = null, // "upper" | "lower" | "core" | "bodyweight"
    val defaultWeightKg: Double? = null,
)

@Serializable
data class TrainingRoutineDay(
    val id: String,
    val day: String,
    val label: String,
    val title: String,
    val focus: String = "",
    val isTrainingDay: Boolean = false,
    val durationMinutes: Int? = null,
    val notes: String? = null,
    val exercises: List<TrainingExercise> = emptyList(),
)

@Serializable
data class TrainingPlanConfig(
    val id: String,
    val name: String,
    val weeklySchedule: List<TrainingRoutineDay> = emptyList(),
    val bodyweightBackup: List<TrainingExercise> = emptyList(),
    val notes: String? = null,
    val updatedAt: String? = null,
)

@Serializable
data class StepRampPhase(
    val id: String,
    val label: String,
    val startWeek: Int,
    val endWeek: Int,
    val minSteps: Int,
    val maxSteps: Int,
    val notes: String? = null,
)

@Serializable
data class CycleCheckpoint(
    val id: String,
    val title: String,
    val dueDate: String, // ISO date YYYY-MM-DD
    val category: String = "milestone", // "lab" | "medication" | "milestone" | "other"
    val provider: String? = null,
    val notes: String? = null,
)

@Serializable
data class CyclePlanConfig(
    val id: String,
    val startDate: String, // YYYY-MM-DD
    val endDate: String, // YYYY-MM-DD
    val gymStartDate: String, // YYYY-MM-DD
    val startWeightKg: Double,
    val milestoneMinKg: Double,
    val milestoneMaxKg: Double,
    val longTermGoalKg: Double,
    val targetWeeklyLossPctMin: Double = 0.5,
    val targetWeeklyLossPctMax: Double = 1.0,
    val stepRampPhases: List<StepRampPhase> = emptyList(),
    val sodiumCapMg: Int = 2000,
    val checkpoints: List<CycleCheckpoint> = emptyList(),
    val notes: String? = null,
    val updatedAt: String? = null,
)

fun RegionalBiometrics.hasAnyMetric(): Boolean = listOf<Any?>(
    neckCm, sleepHours, hrvMs, hydrationLiters,
    chestCm, chestBreadthCm, shoulderCm, systolicBp, diastolicBp, spo2Pct, respirationBpm,
    hipsCm, bodyFatPct,
    bicepRightCm, bicepLeftCm, forearmCm, gripStrengthKg,
    thighCm, calfCm, dailySteps,
).any { it != null }

@Serializable
data class WorkoutSetEntry(
    val id: String,
    val recordedAt: String,
    val exercise: String,
    val zone: BodyZone,
    val weightKg: Double,
    val reps: Int,
    val sets: Int,
    val rpe: Double? = null,
    val notes: String? = null,
)

@Serializable
data class BodyScanRecord(
    val id: String,
    val recordedAt: String,
    val angle: ScanAngle,
    val imageFileName: String, // Stored privately in filesDir/vitalis_scans/
    val weightKg: Double? = null,
    val waistCm: Double? = null,
    val chestCm: Double? = null,
    val hipsCm: Double? = null,
    val bodyFatPct: Double? = null,
    val notes: String? = null,
    val cloudStored: Boolean = false,
    val cloudEncrypted: Boolean = false,
    val cutoutRemoved: Boolean = false,
    val imageMime: String? = null,
)

@Serializable
data class GoalMilestone(
    val id: String,
    val title: String,
    val metric: GoalMetric,
    val startValue: Double? = null,
    val currentValue: Double? = null,
    val targetValue: Double,
    val unit: String,
    val targetDate: String? = null,
    val notes: String? = null,
)

@Serializable
data class ScanCalibration(
    val chestFactor: Double? = null,
    val waistFactor: Double? = null,
    val hipFactor: Double? = null,
    val updatedAt: String? = null,
)

@Serializable
data class HabitDayLog(
    val date: String,
    val weighedIn: Boolean = false,
    val trained: Boolean = false,
    val scanned: Boolean = false,
    val hydrated: Boolean = false,
    val stepsHit: Boolean = false,
)

@Serializable
data class LabMarkerResult(
    val id: String,
    val name: String,
    val canonicalKey: String,
    val category: String = "other",
    val value: Double? = null,
    val valueText: String? = null,
    val qualifier: String? = null,
    val unit: String = "",
    val refLow: Double? = null,
    val refHigh: Double? = null,
    val refText: String? = null,
    val flag: String = "unknown",
    val loincCode: String? = null,
    val panelName: String = "",
    val collectedAt: String = "",
    val notes: String? = null,
)

@Serializable
data class LabReportRecord(
    val id: String,
    val panelName: String,
    val collectedAt: String,
    val sourceFileName: String = "",
    val provider: String? = null,
    val labName: String? = null,
    val specimen: String? = null,
    val status: String? = null,
    val dateEstimated: Boolean = false,
    val importedAt: String = "",
    val markers: List<LabMarkerResult> = emptyList(),
)

@Serializable
data class CareMedication(
    val id: String,
    val name: String,
    val dose: String,
    val frequency: String = "daily", // daily | twice_daily | weekly | as_needed | custom
    val frequencyLabel: String? = null,
    val durationText: String? = null,
    val endDate: String? = null,
    val instructions: String? = null,
    val interactions: String? = null,
    val stepDownPlan: String? = null,
    val takenDates: List<String> = emptyList(),
)

@Serializable
data class CareFollowUp(
    val id: String,
    val title: String,
    val dueDate: String? = null,
    val timeframeText: String? = null,
    val category: String = "action", // appointment | lab | action | other
    val notes: String? = null,
    val completed: Boolean = false,
    val completedAt: String? = null,
)

@Serializable
data class CareLabMention(
    val name: String,
    val value: Double? = null,
    val valueText: String? = null,
    val unit: String? = null,
    val flag: String = "unknown",
    val category: String = "other",
    val note: String? = null,
)

@Serializable
data class CarePlanRecord(
    val id: String,
    val sourceTitle: String,
    val provider: String? = null,
    val messageDate: String,
    val importedAt: String = "",
    val summary: String? = null,
    val medications: List<CareMedication> = emptyList(),
    val followUps: List<CareFollowUp> = emptyList(),
    val lifestyleGuidance: List<String> = emptyList(),
    val labMentions: List<CareLabMention> = emptyList(),
    val dietNotes: String? = null,
)

@Serializable
data class VitalisProfile(
    val unitSystem: UnitSystem = UnitSystem.IMPERIAL,
    val themeMode: ThemeMode = ThemeMode.AUTO,
    val heightCm: Double? = null,
    val targetWeightKg: Double? = null,
    val ageYears: Int? = null,
    val biologicalSex: String? = null, // "male" or "female"
    val activityMultiplier: Double? = null,
    val privacyPinHash: String? = null,
    val biometricLockEnabled: Boolean = false,
    val measurements: List<BodyMeasurement> = emptyList(),
    val workouts: List<WorkoutSetEntry> = emptyList(),
    val regional: RegionalBiometrics = RegionalBiometrics(),
    val regionalHistory: List<RegionalBiometricsEntry> = emptyList(),
    val nutrition: NutritionProfileState? = null,
    val scans: List<BodyScanRecord> = emptyList(),
    val goals: List<GoalMilestone> = emptyList(),
    val labReports: List<LabReportRecord> = emptyList(),
    val carePlans: List<CarePlanRecord> = emptyList(),
    val trainingPlan: TrainingPlanConfig? = null,
    val cyclePlan: CyclePlanConfig? = null,
    val calibration: ScanCalibration = ScanCalibration(),
    val habits: List<HabitDayLog> = emptyList(),
    val deletedIds: DeletedIds = DeletedIds(),
    val updatedAt: String? = null,
    val scanStorageMode: ScanStorageMode = ScanStorageMode.PRIVATE_R2,
    val scanBgModel: ScanBgModel = ScanBgModel.PLAY_SERVICES,
)
