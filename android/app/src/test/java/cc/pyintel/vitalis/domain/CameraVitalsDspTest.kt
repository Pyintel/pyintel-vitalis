package cc.pyintel.vitalis.domain

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.sin

class CameraVitalsDspTest {

    @Test
    fun synthetic72BpmPpgRecoversBpmAndHrv() {
        val processor = PpgSignalProcessor(targetDurationMs = 25_000L)
        val fps = 30.0
        val stepMs = 1000.0 / fps
        val totalFrames = (25.5 * fps).toInt()

        // Generate beat times around 72 BPM (833.3 ms mean IBI) with modest physiological variability.
        val beatTimesMs = mutableListOf<Double>()
        var tBeat = 400.0
        var beatIndex = 0
        while (tBeat < 26_500.0) {
            beatTimesMs.add(tBeat)
            val jitter = if (beatIndex % 2 == 0) 20.0 else -20.0
            tBeat += 833.333 + jitter
            beatIndex++
        }

        var latest = PpgSnapshot()
        for (frame in 0 until totalFrames) {
            val tMs = (frame * stepMs).toLong()
            var pulse = 0.0
            for (bt in beatTimesMs) {
                val dt = tMs - bt
                if (dt > -150.0 && dt < 200.0) {
                    pulse += 6.0 * exp(-(dt * dt) / (2.0 * 48.0 * 48.0))
                }
            }
            // Add slight slow baseline drift to exercise detrending.
            val baselineDrift = 1.5 * sin(2.0 * PI * 0.08 * (tMs / 1000.0))
            val red = 205.0 + baselineDrift + pulse
            val green = 65.0
            val blue = 55.0
            latest = processor.addSample(tMs, red, green, blue)
        }

        assertTrue(latest.fingerDetected)
        assertTrue(latest.isComplete)
        assertNotNull(latest.bpm)
        assertTrue("Expected BPM in 70..74, got ${latest.bpm}", latest.bpm!! in 70..74)
        assertNotNull(latest.hrvRmssdMs)
        assertTrue("Expected HRV in 5..250, got ${latest.hrvRmssdMs}", latest.hrvRmssdMs!! in 5..250)
        assertEquals(120, latest.waveform.size)
        assertTrue(latest.signalQuality > 0.4f)
    }

    @Test
    fun nonFingerRgbReturnsNotDetected() {
        val processor = PpgSignalProcessor()
        val snap = processor.addSample(timestampMs = 1_000L, redMean = 110.0, greenMean = 108.0, blueMean = 105.0)
        assertFalse(snap.fingerDetected)
        assertNull(snap.bpm)
        assertNull(snap.hrvRmssdMs)
        assertEquals(0f, snap.progress, 0.001f)
        assertFalse(snap.isComplete)
    }

    @Test
    fun synthetic15BreathsPerMinRecoversRespirationRate() {
        val processor = RespirationSignalProcessor(targetDurationMs = 30_000L)
        val fps = 15.0
        val stepMs = 1000.0 / fps
        val totalFrames = (30.5 * fps).toInt()
        val freqHz = 15.0 / 60.0 // 0.25 Hz

        var latest = RespirationSnapshot()
        for (frame in 0 until totalFrames) {
            val tMs = (frame * stepMs).toLong()
            val tSec = tMs / 1000.0
            val breathing = 0.02 * sin(2.0 * PI * freqHz * tSec)
            val drift = 0.005 * (tSec / 30.0)
            latest = processor.addSample(
                timestampMs = tMs,
                chestSignal = 0.45 + drift + breathing,
                personDetected = true,
            )
        }

        assertTrue(latest.personDetected)
        assertTrue(latest.isComplete)
        assertNotNull(latest.breathsPerMin)
        assertTrue(
            "Expected respiration in 14.0..16.0 br/min, got ${latest.breathsPerMin}",
            latest.breathsPerMin!! in 14.0..16.0,
        )
        assertEquals(150, latest.waveform.size)
        assertTrue(latest.signalQuality > 0.5f)
    }

    @Test
    fun missingPersonReturnsNotDetectedAndDoesNotComplete() {
        val processor = RespirationSignalProcessor(targetDurationMs = 30_000L)
        var latest = RespirationSnapshot()
        for (frame in 0..40) {
            latest = processor.addSample(
                timestampMs = frame * 1_000L,
                chestSignal = 0.5,
                personDetected = false,
            )
        }
        assertFalse(latest.personDetected)
        assertNull(latest.breathsPerMin)
        assertEquals(0f, latest.progress, 0.001f)
        assertFalse(latest.isComplete)
    }
}
