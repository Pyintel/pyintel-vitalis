package cc.pyintel.vitalis.domain

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

data class PpgSnapshot(
    val fingerDetected: Boolean = false,
    val bpm: Int? = null,
    val hrvRmssdMs: Int? = null,
    val signalQuality: Float = 0f,
    val progress: Float = 0f,
    val waveform: List<Float> = emptyList(),
    val statusMessage: String = "Place fingertip gently over rear camera & flash",
    val isComplete: Boolean = false,
)

class PpgSignalProcessor(private val targetDurationMs: Long = 25_000L) {
    private data class RawSample(val timestampMs: Long, val value: Double)
    private data class PeakCandidate(val timestampMs: Double, val value: Double)

    private val samples = ArrayDeque<RawSample>()
    private var contactStartMs: Long? = null
    private var lastTimestampMs: Long? = null

    fun reset() {
        samples.clear()
        contactStartMs = null
        lastTimestampMs = null
    }

    fun addSample(
        timestampMs: Long,
        redMean: Double,
        greenMean: Double,
        blueMean: Double,
    ): PpgSnapshot {
        val fingerDetected = redMean > 130.0 &&
            redMean > greenMean * 1.35 &&
            redMean > blueMean * 1.35

        if (!fingerDetected) {
            reset()
            return PpgSnapshot(
                fingerDetected = false,
                statusMessage = "Place fingertip gently over rear camera & flash",
            )
        }

        val prevTs = lastTimestampMs
        if (prevTs != null && timestampMs < prevTs) {
            reset()
        }
        lastTimestampMs = timestampMs

        val startMs = contactStartMs ?: timestampMs.also { contactStartMs = it }
        samples.addLast(RawSample(timestampMs, redMean))

        val maxRetainMs = maxOf(targetDurationMs, 25_000L) + 2_000L
        while (samples.isNotEmpty() && timestampMs - samples.first().timestampMs > maxRetainMs) {
            samples.removeFirst()
        }

        val elapsedMs = (timestampMs - startMs).coerceAtLeast(0L)
        val progress = (elapsedMs.toFloat() / targetDurationMs.coerceAtLeast(1L).toFloat())
            .coerceIn(0f, 1f)

        if (samples.size < 12) {
            return PpgSnapshot(
                fingerDetected = true,
                progress = progress,
                statusMessage = "Hold still — calibrating sensor...",
            )
        }

        val n = samples.size
        val times = LongArray(n)
        val raw = DoubleArray(n)
        var idx = 0
        for (s in samples) {
            times[idx] = s.timestampMs
            raw[idx] = s.value
            idx++
        }

        // Detrend with ~0.75s centered rolling mean subtraction (O(N) sliding window).
        val detrendHalfMs = 375L
        val detrended = DoubleArray(n)
        var winStart = 0
        var winEnd = 0
        var winSum = 0.0
        for (i in 0 until n) {
            val t = times[i]
            while (winEnd < n && times[winEnd] <= t + detrendHalfMs) {
                winSum += raw[winEnd]
                winEnd++
            }
            while (winStart < winEnd && times[winStart] < t - detrendHalfMs) {
                winSum -= raw[winStart]
                winStart++
            }
            val count = (winEnd - winStart).coerceAtLeast(1)
            detrended[i] = raw[i] - (winSum / count)
        }

        // Smooth with ~0.12s centered moving average (O(N) sliding window).
        val smoothHalfMs = 60L
        val smoothed = DoubleArray(n)
        winStart = 0
        winEnd = 0
        winSum = 0.0
        for (i in 0 until n) {
            val t = times[i]
            while (winEnd < n && times[winEnd] <= t + smoothHalfMs) {
                winSum += detrended[winEnd]
                winEnd++
            }
            while (winStart < winEnd && times[winStart] < t - smoothHalfMs) {
                winSum -= detrended[winStart]
                winStart++
            }
            val count = (winEnd - winStart).coerceAtLeast(1)
            smoothed[i] = winSum / count
        }

        // Build normalized waveform from the last 120 smoothed samples.
        val waveformStart = (n - WAVEFORM_SIZE).coerceAtLeast(0)
        var maxAbs = 0.0
        for (i in waveformStart until n) {
            val a = abs(smoothed[i])
            if (a > maxAbs) maxAbs = a
        }
        val normScale = if (maxAbs > 1e-6) maxAbs else 1.0
        val waveform = ArrayList<Float>(n - waveformStart)
        for (i in waveformStart until n) {
            waveform.add((smoothed[i] / normScale).toFloat().coerceIn(-1f, 1f))
        }

        // Adaptive threshold over the smoothed window, skipping initial warm-up transient.
        val analysisStartTime = times[0] + 400L
        var sum = 0.0
        var sumSq = 0.0
        var statsCount = 0
        for (i in 0 until n) {
            if (times[i] >= analysisStartTime) {
                val v = smoothed[i]
                sum += v
                sumSq += v * v
                statsCount++
            }
        }

        if (statsCount < 10) {
            return PpgSnapshot(
                fingerDetected = true,
                progress = progress,
                waveform = waveform,
                statusMessage = "Hold still — locking onto pulse...",
            )
        }

        val mean = sum / statsCount
        val variance = (sumSq / statsCount - mean * mean).coerceAtLeast(0.0)
        val std = sqrt(variance)
        val threshold = mean + 0.35 * std

        val peaks = ArrayList<PeakCandidate>()
        if (std > 1e-4) {
            for (i in 1 until n - 1) {
                if (times[i] < analysisStartTime) continue
                val y0 = smoothed[i - 1]
                val y1 = smoothed[i]
                val y2 = smoothed[i + 1]
                if (y1 > threshold && y1 >= y0 && y1 > y2) {
                    // Parabolic interpolation for sub-frame peak timing accuracy.
                    val denom = y0 - 2.0 * y1 + y2
                    val peakTime = if (abs(denom) > 1e-9) {
                        val delta = (0.5 * (y0 - y2) / denom).coerceIn(-0.5, 0.5)
                        if (delta >= 0.0) {
                            times[i] + delta * (times[i + 1] - times[i])
                        } else {
                            times[i] + delta * (times[i] - times[i - 1])
                        }
                    } else {
                        times[i].toDouble()
                    }

                    val lastPeak = peaks.lastOrNull()
                    if (lastPeak == null || peakTime - lastPeak.timestampMs >= REFRACTORY_MS) {
                        peaks.add(PeakCandidate(peakTime, y1))
                    } else if (y1 > lastPeak.value) {
                        peaks[peaks.lastIndex] = PeakCandidate(peakTime, y1)
                    }
                }
            }
        }

        // Compute and filter inter-beat intervals (IBIs).
        val rawIbis = ArrayList<Double>()
        for (i in 1 until peaks.size) {
            val ibi = peaks[i].timestampMs - peaks[i - 1].timestampMs
            if (ibi in MIN_IBI_MS..MAX_IBI_MS) {
                rawIbis.add(ibi)
            }
        }

        val validIbis = if (rawIbis.isNotEmpty()) {
            val initialMedian = median(rawIbis)
            val low = initialMedian * 0.75
            val high = initialMedian * 1.25
            rawIbis.filter { it in low..high }
        } else {
            emptyList()
        }

        val bpm = if (validIbis.size >= 4) {
            val medIbi = median(validIbis)
            (60_000.0 / medIbi).roundToInt().coerceIn(40, 190)
        } else {
            null
        }

        val hrvRmssdMs = if (validIbis.size >= 6) {
            var diffSqSum = 0.0
            val diffCount = validIbis.size - 1
            for (i in 1 until validIbis.size) {
                val d = validIbis[i] - validIbis[i - 1]
                diffSqSum += d * d
            }
            sqrt(diffSqSum / diffCount).roundToInt().coerceIn(5, 250)
        } else {
            null
        }

        // Signal quality combining IBI consistency and waveform crest-factor SNR.
        val quality = if (validIbis.size >= 2 && std > 1e-4) {
            val med = median(validIbis)
            val meanIbi = validIbis.average()
            val ibiStd = sqrt(validIbis.sumOf { (it - meanIbi) * (it - meanIbi) } / validIbis.size)
            val cv = ibiStd / med.coerceAtLeast(1.0)
            val consistencyScore = (1.0 - cv / 0.35).coerceIn(0.0, 1.0)

            val avgPeakHeight = peaks.map { it.value - mean }.average().coerceAtLeast(0.0)
            val snrScore = (avgPeakHeight / (1.8 * std)).coerceIn(0.0, 1.0)

            val sampleFactor = (validIbis.size / 6.0).coerceIn(0.0, 1.0)
            (sampleFactor * (0.65 * consistencyScore + 0.35 * snrScore))
                .toFloat()
                .coerceIn(0f, 1f)
        } else {
            0f
        }

        val isComplete = progress >= 1f && bpm != null
        val statusMessage = when {
            isComplete -> "Measurement complete"
            bpm == null -> "Hold still — locking onto pulse..."
            quality < 0.35f -> "Hold fingertip gently — avoid pressing hard"
            else -> "Measuring pulse..."
        }

        return PpgSnapshot(
            fingerDetected = true,
            bpm = bpm,
            hrvRmssdMs = hrvRmssdMs,
            signalQuality = quality,
            progress = progress,
            waveform = waveform,
            statusMessage = statusMessage,
            isComplete = isComplete,
        )
    }

    private fun median(values: List<Double>): Double {
        val sorted = values.sorted()
        val mid = sorted.size / 2
        return if (sorted.size % 2 == 1) {
            sorted[mid]
        } else {
            (sorted[mid - 1] + sorted[mid]) * 0.5
        }
    }

    companion object {
        private const val REFRACTORY_MS = 330.0
        private const val MIN_IBI_MS = 350.0
        private const val MAX_IBI_MS = 1500.0
        private const val WAVEFORM_SIZE = 120
    }
}

data class RespirationSnapshot(
    val personDetected: Boolean = false,
    val breathsPerMin: Double? = null,
    val signalQuality: Float = 0f,
    val progress: Float = 0f,
    val waveform: List<Float> = emptyList(),
    val statusMessage: String = "Prop phone facing your chest & breathe naturally",
    val isComplete: Boolean = false,
)

class RespirationSignalProcessor(private val targetDurationMs: Long = 30_000L) {
    private data class RespSample(val activeTimeMs: Long, val value: Double)

    private val samples = ArrayDeque<RespSample>()
    private var lastWallTimestampMs: Long? = null
    private var activeTimeMs: Long = 0L
    private var lastBreathsPerMin: Double? = null
    private var lastWaveform: List<Float> = emptyList()

    fun reset() {
        samples.clear()
        lastWallTimestampMs = null
        activeTimeMs = 0L
        lastBreathsPerMin = null
        lastWaveform = emptyList()
    }

    fun addSample(
        timestampMs: Long,
        chestSignal: Double,
        personDetected: Boolean,
    ): RespirationSnapshot {
        val currentProgress = (activeTimeMs.toFloat() / targetDurationMs.coerceAtLeast(1L).toFloat())
            .coerceIn(0f, 1f)

        if (!personDetected) {
            lastWallTimestampMs = timestampMs
            return RespirationSnapshot(
                personDetected = false,
                breathsPerMin = lastBreathsPerMin,
                signalQuality = 0f,
                progress = currentProgress,
                waveform = lastWaveform,
                statusMessage = "Prop phone facing your chest & breathe naturally",
                isComplete = false,
            )
        }

        val prevWall = lastWallTimestampMs
        if (prevWall == null) {
            lastWallTimestampMs = timestampMs
        } else {
            val dt = timestampMs - prevWall
            when {
                dt < 0L -> {
                    reset()
                    lastWallTimestampMs = timestampMs
                }
                dt in 1L..MAX_CONTINUOUS_GAP_MS -> {
                    activeTimeMs += dt
                    lastWallTimestampMs = timestampMs
                }
                dt > MAX_CONTINUOUS_GAP_MS -> {
                    // Person stepped away briefly: advance timeline smoothly without counting absence.
                    activeTimeMs += 33L
                    lastWallTimestampMs = timestampMs
                }
                else -> {
                    // Duplicate timestamp; ignore to keep time strictly non-decreasing.
                    return RespirationSnapshot(
                        personDetected = true,
                        breathsPerMin = lastBreathsPerMin,
                        signalQuality = 0f,
                        progress = currentProgress,
                        waveform = lastWaveform,
                        statusMessage = "Breathe naturally — measuring chest motion...",
                        isComplete = currentProgress >= 1f && lastBreathsPerMin != null,
                    )
                }
            }
        }

        samples.addLast(RespSample(activeTimeMs, chestSignal))

        val maxRetainMs = maxOf(targetDurationMs, 30_000L) + 2_000L
        while (samples.isNotEmpty() && activeTimeMs - samples.first().activeTimeMs > maxRetainMs) {
            samples.removeFirst()
        }

        val progress = (activeTimeMs.toFloat() / targetDurationMs.coerceAtLeast(1L).toFloat())
            .coerceIn(0f, 1f)

        val spanMs = if (samples.size >= 2) {
            samples.last().activeTimeMs - samples.first().activeTimeMs
        } else {
            0L
        }

        if (spanMs < MIN_ANALYSIS_SPAN_MS || samples.size < 16) {
            val rawWaveform = buildSimpleWaveform()
            lastWaveform = rawWaveform
            return RespirationSnapshot(
                personDetected = true,
                breathsPerMin = null,
                signalQuality = 0f,
                progress = progress,
                waveform = rawWaveform,
                statusMessage = "Breathe naturally — gathering baseline...",
                isComplete = false,
            )
        }

        // Uniformly resample onto 10 Hz grid.
        val t0 = samples.first().activeTimeMs
        val rawList = ArrayList<RespSample>(samples)
        val gridCount = ((spanMs / RESAMPLE_STEP_MS).toInt() + 1).coerceAtLeast(2)
        val resampled = DoubleArray(gridCount)
        var cursor = 0
        for (i in 0 until gridCount) {
            val targetT = t0 + i * RESAMPLE_STEP_MS
            while (cursor < rawList.size - 2 && rawList[cursor + 1].activeTimeMs < targetT) {
                cursor++
            }
            val s0 = rawList[cursor]
            val s1 = rawList[(cursor + 1).coerceAtMost(rawList.lastIndex)]
            val dt = s1.activeTimeMs - s0.activeTimeMs
            resampled[i] = if (dt <= 0L) {
                s0.value
            } else {
                val frac = ((targetT - s0.activeTimeMs).toDouble() / dt.toDouble()).coerceIn(0.0, 1.0)
                s0.value + frac * (s1.value - s0.value)
            }
        }

        // Step 1: Linear trend removal (preserves low breathing rates cleanly).
        val n = resampled.size
        val meanX = (n - 1) * 0.5
        val meanY = resampled.average()
        var num = 0.0
        var den = 0.0
        for (i in 0 until n) {
            val dx = i - meanX
            num += dx * (resampled[i] - meanY)
            den += dx * dx
        }
        val slope = if (den > 1e-12) num / den else 0.0
        val intercept = meanY - slope * meanX

        val linearDetrended = DoubleArray(n) { i -> resampled[i] - (intercept + slope * i) }

        // Step 2: Subtract ~8s centered rolling mean to remove slow non-linear wander.
        val baselineHalf = 40 // ±4.0s at 10 Hz
        val detrended = DoubleArray(n)
        for (i in 0 until n) {
            val lo = (i - baselineHalf).coerceAtLeast(0)
            val hi = (i + baselineHalf).coerceAtMost(n - 1)
            var sum = 0.0
            for (j in lo..hi) sum += linearDetrended[j]
            detrended[i] = linearDetrended[i] - (sum / (hi - lo + 1))
        }

        // Step 3: Smooth with ~0.8s centered moving average (±4 samples = 0.9s window at 10 Hz).
        val smoothHalf = 3 // ±0.3s = 0.7s window, retains 34 br/min strongly while smoothing jitter
        val smoothed = DoubleArray(n)
        for (i in 0 until n) {
            val lo = (i - smoothHalf).coerceAtLeast(0)
            val hi = (i + smoothHalf).coerceAtMost(n - 1)
            var sum = 0.0
            for (j in lo..hi) sum += detrended[j]
            smoothed[i] = sum / (hi - lo + 1)
        }

        // Build normalized waveform from last 150 samples (15s at 10 Hz).
        val waveStart = (n - WAVEFORM_SIZE).coerceAtLeast(0)
        var maxAbs = 0.0
        for (i in waveStart until n) {
            val a = abs(smoothed[i])
            if (a > maxAbs) maxAbs = a
        }
        val normScale = if (maxAbs > 1e-9) maxAbs else 1.0
        val waveform = ArrayList<Float>(n - waveStart)
        for (i in waveStart until n) {
            waveform.add((smoothed[i] / normScale).toFloat().coerceIn(-1f, 1f))
        }
        lastWaveform = waveform

        // Apply Hann window before DFT spectral scan across 6.0..34.0 br/min in 0.5 br/min steps.
        val windowed = DoubleArray(n) { i ->
            val w = 0.5 * (1.0 - cos(2.0 * PI * i / (n - 1).coerceAtLeast(1)))
            smoothed[i] * w
        }

        var bestBpm = MIN_BR_PER_MIN
        var peakPower = -1.0
        var totalPower = 0.0
        var freqCount = 0

        var candidateBpm = MIN_BR_PER_MIN
        while (candidateBpm <= MAX_BR_PER_MIN + 1e-9) {
            val freqHz = candidateBpm / 60.0
            val omega = 2.0 * PI * freqHz / RESAMPLE_RATE_HZ
            var re = 0.0
            var im = 0.0
            for (i in 0 until n) {
                val angle = omega * i
                val v = windowed[i]
                re += v * cos(angle)
                im -= v * sin(angle)
            }
            val power = re * re + im * im
            totalPower += power
            freqCount++
            if (power > peakPower) {
                peakPower = power
                bestBpm = candidateBpm
            }
            candidateBpm += BR_STEP
        }

        val meanPower = if (freqCount > 0) totalPower / freqCount else 0.0
        val peakToMean = if (meanPower > 1e-12) peakPower / meanPower else 0.0
        val quality = ((peakToMean - 1.5) / 8.5).toFloat().coerceIn(0f, 1f)

        val breathsPerMin = if (maxAbs > 1e-9) bestBpm else null
        lastBreathsPerMin = breathsPerMin

        val isComplete = progress >= 1f && breathsPerMin != null
        val statusMessage = when {
            isComplete -> "Measurement complete"
            breathsPerMin == null -> "Hold steady — detecting chest rise..."
            quality < 0.3f -> "Stay still and face the camera"
            else -> "Measuring breathing rate..."
        }

        return RespirationSnapshot(
            personDetected = true,
            breathsPerMin = breathsPerMin,
            signalQuality = quality,
            progress = progress,
            waveform = waveform,
            statusMessage = statusMessage,
            isComplete = isComplete,
        )
    }

    private fun buildSimpleWaveform(): List<Float> {
        if (samples.size < 2) return emptyList()
        val tail = samples.toList().takeLast(WAVEFORM_SIZE)
        val mean = tail.map { it.value }.average()
        val centered = tail.map { it.value - mean }
        val maxAbs = centered.maxOfOrNull { abs(it) } ?: 0.0
        val scale = if (maxAbs > 1e-9) maxAbs else 1.0
        return centered.map { (it / scale).toFloat().coerceIn(-1f, 1f) }
    }

    companion object {
        private const val MIN_ANALYSIS_SPAN_MS = 8_000L
        private const val MAX_CONTINUOUS_GAP_MS = 1_500L
        private const val RESAMPLE_STEP_MS = 100L
        private const val RESAMPLE_RATE_HZ = 10.0
        private const val MIN_BR_PER_MIN = 6.0
        private const val MAX_BR_PER_MIN = 34.0
        private const val BR_STEP = 0.5
        private const val WAVEFORM_SIZE = 150
    }
}
