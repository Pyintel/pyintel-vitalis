package cc.pyintel.vitalis.hardware

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.BloodPressureRecord
import androidx.health.connect.client.records.BodyFatRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.HeightRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.records.metadata.Metadata
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import androidx.health.connect.client.units.Length
import androidx.health.connect.client.units.Mass
import androidx.health.connect.client.units.Percentage
import androidx.health.connect.client.units.Pressure
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit

data class HealthConnectSnapshot(
    val weightKg: Double? = null,
    val weightDate: String? = null,
    val heightCm: Double? = null,
    val heightDate: String? = null,
    val restingHrBpm: Int? = null,
    val hrDate: String? = null,
    val bodyFatPct: Double? = null,
    val bodyFatDate: String? = null,
    val systolicBp: Int? = null,
    val diastolicBp: Int? = null,
    val bpDate: String? = null,
    val todaySteps: Int? = null,
    val sleepHours: Double? = null,
    val sleepDate: String? = null,
    val sleepHistory: Map<String, Double> = emptyMap(),
    val grantedReadTypes: Set<String> = emptySet(),
    val grantedWriteTypes: Set<String> = emptySet(),
)

enum class HealthConnectStatus {
    AVAILABLE,
    UPDATE_REQUIRED,
    UNAVAILABLE,
}

object HealthConnectManager {
    const val TYPE_WEIGHT = "weight"
    const val TYPE_HEIGHT = "height"
    const val TYPE_HEART_RATE = "heartRate"
    const val TYPE_RESTING_HEART_RATE = "restingHeartRate"
    const val TYPE_BODY_FAT = "bodyFat"
    const val TYPE_BLOOD_PRESSURE = "bloodPressure"
    const val TYPE_STEPS = "steps"
    const val TYPE_SLEEP = "sleep"

    val permissions: Set<String> = setOf(
        HealthPermission.getReadPermission(WeightRecord::class),
        HealthPermission.getReadPermission(HeightRecord::class),
        HealthPermission.getReadPermission(HeartRateRecord::class),
        HealthPermission.getReadPermission(RestingHeartRateRecord::class),
        HealthPermission.getReadPermission(BodyFatRecord::class),
        HealthPermission.getReadPermission(BloodPressureRecord::class),
        HealthPermission.getReadPermission(StepsRecord::class),
        HealthPermission.getReadPermission(SleepSessionRecord::class),
        HealthPermission.getWritePermission(WeightRecord::class),
        HealthPermission.getWritePermission(HeightRecord::class),
        HealthPermission.getWritePermission(BodyFatRecord::class),
        HealthPermission.getWritePermission(RestingHeartRateRecord::class),
        HealthPermission.getWritePermission(BloodPressureRecord::class),
    )

    fun status(context: Context): HealthConnectStatus =
        when (HealthConnectClient.getSdkStatus(context)) {
            HealthConnectClient.SDK_AVAILABLE -> HealthConnectStatus.AVAILABLE
            HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> HealthConnectStatus.UPDATE_REQUIRED
            else -> HealthConnectStatus.UNAVAILABLE
        }

    suspend fun getGrantedPermissions(context: Context): Set<String> {
        if (status(context) != HealthConnectStatus.AVAILABLE) return emptySet()
        val client = HealthConnectClient.getOrCreate(context)
        return runCatching { client.permissionController.getGrantedPermissions() }.getOrDefault(emptySet())
    }

    suspend fun hasAllPermissions(context: Context): Boolean {
        val granted = getGrantedPermissions(context)
        return granted.isNotEmpty() && granted.containsAll(permissions)
    }

    suspend fun hasAnyPermission(context: Context): Boolean {
        val granted = getGrantedPermissions(context)
        return permissions.any { it in granted }
    }

    private fun extractReadTypes(granted: Set<String>): Set<String> = buildSet {
        if (HealthPermission.getReadPermission(WeightRecord::class) in granted) add(TYPE_WEIGHT)
        if (HealthPermission.getReadPermission(HeightRecord::class) in granted) add(TYPE_HEIGHT)
        if (HealthPermission.getReadPermission(HeartRateRecord::class) in granted) add(TYPE_HEART_RATE)
        if (HealthPermission.getReadPermission(RestingHeartRateRecord::class) in granted) add(TYPE_RESTING_HEART_RATE)
        if (HealthPermission.getReadPermission(BodyFatRecord::class) in granted) add(TYPE_BODY_FAT)
        if (HealthPermission.getReadPermission(BloodPressureRecord::class) in granted) add(TYPE_BLOOD_PRESSURE)
        if (HealthPermission.getReadPermission(StepsRecord::class) in granted) add(TYPE_STEPS)
        if (HealthPermission.getReadPermission(SleepSessionRecord::class) in granted) add(TYPE_SLEEP)
    }

    private fun extractWriteTypes(granted: Set<String>): Set<String> = buildSet {
        if (HealthPermission.getWritePermission(WeightRecord::class) in granted) add(TYPE_WEIGHT)
        if (HealthPermission.getWritePermission(HeightRecord::class) in granted) add(TYPE_HEIGHT)
        if (HealthPermission.getWritePermission(BodyFatRecord::class) in granted) add(TYPE_BODY_FAT)
        if (HealthPermission.getWritePermission(RestingHeartRateRecord::class) in granted) add(TYPE_RESTING_HEART_RATE)
        if (HealthPermission.getWritePermission(BloodPressureRecord::class) in granted) add(TYPE_BLOOD_PRESSURE)
    }

    private fun Instant.toLocalIsoDate(): String =
        this.atZone(ZoneId.systemDefault()).toLocalDate().toString()

    suspend fun readLatestSnapshot(context: Context): HealthConnectSnapshot? {
        if (status(context) != HealthConnectStatus.AVAILABLE) return null
        val client = HealthConnectClient.getOrCreate(context)
        val granted = runCatching { client.permissionController.getGrantedPermissions() }.getOrElse { return null }
        val readTypes = extractReadTypes(granted)
        val writeTypes = extractWriteTypes(granted)

        val now = Instant.now()
        val ninetyDaysAgo = now.minus(90, ChronoUnit.DAYS)
        val startOfToday = LocalDate.now().atStartOfDay(ZoneId.systemDefault()).toInstant()

        val weightRecord = if (TYPE_WEIGHT in readTypes) {
            runCatching {
                client.readRecords(
                    ReadRecordsRequest(
                        recordType = WeightRecord::class,
                        timeRangeFilter = TimeRangeFilter.between(ninetyDaysAgo, now),
                        ascendingOrder = false,
                        pageSize = 20,
                    ),
                ).records.maxByOrNull { it.time }
            }.getOrNull()
        } else {
            null
        }

        val heightRecord = if (TYPE_HEIGHT in readTypes) {
            runCatching {
                client.readRecords(
                    ReadRecordsRequest(
                        recordType = HeightRecord::class,
                        timeRangeFilter = TimeRangeFilter.before(now),
                        ascendingOrder = false,
                        pageSize = 1,
                    ),
                ).records.maxByOrNull { it.time }
            }.getOrNull()
        } else {
            null
        }

        val restingHrRecord = if (TYPE_RESTING_HEART_RATE in readTypes) {
            runCatching {
                client.readRecords(
                    ReadRecordsRequest(
                        recordType = RestingHeartRateRecord::class,
                        timeRangeFilter = TimeRangeFilter.between(now.minus(30, ChronoUnit.DAYS), now),
                        ascendingOrder = false,
                        pageSize = 20,
                    ),
                ).records.maxByOrNull { it.time }
            }.getOrNull()
        } else {
            null
        }

        var fallbackHrBpm: Int? = null
        var fallbackHrDate: String? = null
        if (restingHrRecord == null && TYPE_HEART_RATE in readTypes) {
            runCatching {
                val records = client.readRecords(
                    ReadRecordsRequest(
                        recordType = HeartRateRecord::class,
                        timeRangeFilter = TimeRangeFilter.between(now.minus(7, ChronoUnit.DAYS), now),
                        ascendingOrder = false,
                        pageSize = 20,
                    ),
                ).records
                val validSamples = records
                    .flatMap { it.samples }
                    .map { it.beatsPerMinute }
                    .filter { it in 35L..220L }
                    .sorted()
                if (validSamples.isNotEmpty()) {
                    // Use 25th percentile instead of minimum to reject optical dropout spikes.
                    val p25Index = ((validSamples.size - 1) * 0.25).toInt().coerceIn(0, validSamples.lastIndex)
                    fallbackHrBpm = validSamples[p25Index].toInt()
                    fallbackHrDate = records.maxByOrNull { it.endTime }?.endTime?.toLocalIsoDate()
                }
            }
        }

        val bodyFatRecord = if (TYPE_BODY_FAT in readTypes) {
            runCatching {
                client.readRecords(
                    ReadRecordsRequest(
                        recordType = BodyFatRecord::class,
                        timeRangeFilter = TimeRangeFilter.between(ninetyDaysAgo, now),
                        ascendingOrder = false,
                        pageSize = 20,
                    ),
                ).records.maxByOrNull { it.time }
            }.getOrNull()
        } else {
            null
        }

        val bpRecord = if (TYPE_BLOOD_PRESSURE in readTypes) {
            runCatching {
                client.readRecords(
                    ReadRecordsRequest(
                        recordType = BloodPressureRecord::class,
                        timeRangeFilter = TimeRangeFilter.between(ninetyDaysAgo, now),
                        ascendingOrder = false,
                        pageSize = 20,
                    ),
                ).records.maxByOrNull { it.time }
            }.getOrNull()
        } else {
            null
        }

        val steps = if (TYPE_STEPS in readTypes) {
            runCatching {
                client.aggregate(
                    AggregateRequest(
                        metrics = setOf(StepsRecord.COUNT_TOTAL),
                        timeRangeFilter = TimeRangeFilter.between(startOfToday, now),
                    ),
                )[StepsRecord.COUNT_TOTAL]?.toInt()
            }.getOrNull()
        } else {
            null
        }

        // Read the past 7 nights of sleep (summing sessions ending on each wake date).
        var sleepHours: Double? = null
        var sleepDate: String? = null
        val sleepHistory = linkedMapOf<String, Double>()
        if (TYPE_SLEEP in readTypes) {
            runCatching {
                val sessions = client.readRecords(
                    ReadRecordsRequest(
                        recordType = SleepSessionRecord::class,
                        timeRangeFilter = TimeRangeFilter.between(now.minus(7, ChronoUnit.DAYS), now),
                        ascendingOrder = false,
                        pageSize = 50,
                    ),
                ).records
                if (sessions.isNotEmpty()) {
                    val byWakeDate = sessions.groupBy { it.endTime.toLocalIsoDate() }
                    byWakeDate.keys.sorted().forEach { date ->
                        val totalMinutes = byWakeDate[date].orEmpty().sumOf { session ->
                            java.time.Duration.between(session.startTime, session.endTime)
                                .toMinutes()
                                .coerceAtLeast(0L)
                        }
                        if (totalMinutes > 0L) {
                            val hrs = kotlin.math.round((totalMinutes / 60.0) * 10.0) / 10.0
                            sleepHistory[date] = hrs
                        }
                    }
                    val latestWakeDate = sleepHistory.keys.maxOrNull()
                    if (latestWakeDate != null) {
                        sleepHours = sleepHistory[latestWakeDate]
                        sleepDate = latestWakeDate
                    }
                }
            }
        }

        return HealthConnectSnapshot(
            weightKg = weightRecord?.weight?.inKilograms,
            weightDate = weightRecord?.time?.toLocalIsoDate(),
            heightCm = heightRecord?.height?.inMeters?.times(100.0),
            heightDate = heightRecord?.time?.toLocalIsoDate(),
            restingHrBpm = restingHrRecord?.beatsPerMinute?.toInt() ?: fallbackHrBpm,
            hrDate = restingHrRecord?.time?.toLocalIsoDate() ?: fallbackHrDate,
            bodyFatPct = bodyFatRecord?.percentage?.value,
            bodyFatDate = bodyFatRecord?.time?.toLocalIsoDate(),
            systolicBp = bpRecord?.systolic?.inMillimetersOfMercury?.toInt(),
            diastolicBp = bpRecord?.diastolic?.inMillimetersOfMercury?.toInt(),
            bpDate = bpRecord?.time?.toLocalIsoDate(),
            todaySteps = steps,
            sleepHours = sleepHours,
            sleepDate = sleepDate,
            sleepHistory = sleepHistory,
            grantedReadTypes = readTypes,
            grantedWriteTypes = writeTypes,
        )
    }

    suspend fun writeVitals(
        context: Context,
        recordedAt: String,
        weightKg: Double? = null,
        heightCm: Double? = null,
        bodyFatPct: Double? = null,
        restingHrBpm: Int? = null,
        systolicBp: Int? = null,
        diastolicBp: Int? = null,
        recordId: String? = null,
    ): Int {
        if (status(context) != HealthConnectStatus.AVAILABLE) return 0
        val client = HealthConnectClient.getOrCreate(context)
        val granted = runCatching { client.permissionController.getGrantedPermissions() }.getOrElse { return 0 }

        val instant = if (recordedAt == LocalDate.now().toString()) {
            Instant.now()
        } else {
            cc.pyintel.vitalis.domain.VitalisMath.parseEpochMillisOrNull(recordedAt)
                ?.let(Instant::ofEpochMilli)
                ?: Instant.now()
        }
        val zoneOffset = ZoneId.systemDefault().rules.getOffset(instant)
        val version = System.currentTimeMillis()

        fun metaFor(clientRecordId: String): Metadata = Metadata(
            clientRecordId = clientRecordId,
            clientRecordVersion = version,
            recordingMethod = Metadata.RECORDING_METHOD_MANUAL_ENTRY,
        )

        val records = mutableListOf<Record>()
        if (
            weightKg != null && weightKg > 0.0 &&
            HealthPermission.getWritePermission(WeightRecord::class) in granted
        ) {
            val wtKey = recordId?.takeIf { it.isNotBlank() } ?: recordedAt
            records += WeightRecord(
                time = instant,
                zoneOffset = zoneOffset,
                weight = Mass.kilograms(weightKg),
                metadata = metaFor("vitalis-wt-$wtKey"),
            )
        }
        if (
            heightCm != null && heightCm > 0.0 &&
            HealthPermission.getWritePermission(HeightRecord::class) in granted
        ) {
            records += HeightRecord(
                time = instant,
                zoneOffset = zoneOffset,
                height = Length.meters(heightCm / 100.0),
                metadata = metaFor("vitalis-ht-$recordedAt"),
            )
        }
        if (
            bodyFatPct != null && bodyFatPct in 2.0..70.0 &&
            HealthPermission.getWritePermission(BodyFatRecord::class) in granted
        ) {
            records += BodyFatRecord(
                time = instant,
                zoneOffset = zoneOffset,
                percentage = Percentage(bodyFatPct),
                metadata = metaFor("vitalis-bf-$recordedAt"),
            )
        }
        if (
            restingHrBpm != null && restingHrBpm in 25..220 &&
            HealthPermission.getWritePermission(RestingHeartRateRecord::class) in granted
        ) {
            records += RestingHeartRateRecord(
                time = instant,
                zoneOffset = zoneOffset,
                beatsPerMinute = restingHrBpm.toLong(),
                metadata = metaFor("vitalis-rhr-$recordedAt"),
            )
        }
        if (
            systolicBp != null && diastolicBp != null &&
            systolicBp in 60..260 && diastolicBp in 35..160 &&
            HealthPermission.getWritePermission(BloodPressureRecord::class) in granted
        ) {
            records += BloodPressureRecord(
                time = instant,
                zoneOffset = zoneOffset,
                systolic = Pressure.millimetersOfMercury(systolicBp.toDouble()),
                diastolic = Pressure.millimetersOfMercury(diastolicBp.toDouble()),
                metadata = metaFor("vitalis-bp-$recordedAt"),
            )
        }

        if (records.isEmpty()) return 0
        return runCatching {
            client.insertRecords(records)
            records.size
        }.getOrDefault(0)
    }
}
