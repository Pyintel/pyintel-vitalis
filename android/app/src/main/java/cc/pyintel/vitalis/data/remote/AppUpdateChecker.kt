package cc.pyintel.vitalis.data.remote

import cc.pyintel.vitalis.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

data class AppUpdateInfo(
    val version: String,
    val tagName: String,
    val apkUrl: String,
    val releaseUrl: String,
)

object AppUpdateChecker {
    private const val LATEST_RELEASE_API =
        "https://api.github.com/repos/Pyintel/pyintel-vitalis/releases/latest"
    private const val TIMEOUT_MS = 6_000

    /**
     * Checks GitHub Releases for a version newer than [currentVersion].
     * Returns null when already up to date, offline, or if the response cannot be parsed.
     */
    suspend fun checkForUpdate(
        currentVersion: String = BuildConfig.VERSION_NAME,
    ): AppUpdateInfo? = withContext(Dispatchers.IO) {
        runCatching {
            val conn = (URL(LATEST_RELEASE_API).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = TIMEOUT_MS
                readTimeout = TIMEOUT_MS
                setRequestProperty("Accept", "application/vnd.github+json")
                setRequestProperty("User-Agent", "PyIntel-Vitalis-Android/${currentVersion}")
            }
            try {
                if (conn.responseCode !in 200..299) return@withContext null
                val body = conn.inputStream.bufferedReader().use { it.readText() }
                val json = JSONObject(body)
                if (json.optBoolean("draft", false) || json.optBoolean("prerelease", false)) {
                    return@withContext null
                }
                val tagName = json.optString("tag_name").trim()
                if (tagName.isEmpty()) return@withContext null
                val latestVersion = tagName.removePrefix("v").removePrefix("V").trim()
                if (!isNewerVersion(latestVersion, currentVersion)) return@withContext null

                val releaseUrl = json.optString("html_url").ifBlank {
                    "https://github.com/Pyintel/pyintel-vitalis/releases/tag/$tagName"
                }
                var apkUrl = releaseUrl
                val assets = json.optJSONArray("assets")
                if (assets != null) {
                    for (i in 0 until assets.length()) {
                        val asset = assets.optJSONObject(i) ?: continue
                        val name = asset.optString("name")
                        val dl = asset.optString("browser_download_url")
                        if (name.endsWith(".apk", ignoreCase = true) && dl.isNotBlank()) {
                            apkUrl = dl
                            break
                        }
                    }
                }
                AppUpdateInfo(
                    version = latestVersion,
                    tagName = tagName,
                    apkUrl = apkUrl,
                    releaseUrl = releaseUrl,
                )
            } finally {
                conn.disconnect()
            }
        }.getOrNull()
    }

    internal fun isNewerVersion(candidate: String, current: String): Boolean {
        val cParts = candidate.split(".", "-").map { it.toIntOrNull() }
        val curParts = current.split(".", "-").map { it.toIntOrNull() }
        val maxLen = maxOf(cParts.size, curParts.size)
        for (i in 0 until maxLen) {
            val a = cParts.getOrNull(i) ?: 0
            val b = curParts.getOrNull(i) ?: 0
            if (a != b) return a > b
        }
        return false
    }
}
