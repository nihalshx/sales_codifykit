package expo.modules.calllog

import android.Manifest
import android.content.pm.PackageManager
import android.provider.CallLog
import androidx.core.content.ContextCompat
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Reads outgoing calls from the phone's own call log, for assigned lead numbers only.
 * Numbers that aren't in the list given by the app are never returned to JavaScript,
 * so they can never be uploaded. Call audio is never touched.
 */
class CallLogModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("CallLog")

    Function("hasPermission") {
      val ctx = appContext.reactContext ?: return@Function false
      ContextCompat.checkSelfPermission(ctx, Manifest.permission.READ_CALL_LOG) == PackageManager.PERMISSION_GRANTED
    }

    AsyncFunction("getCallsSince") { sinceMs: Double, numbers: List<String> ->
      val ctx = appContext.reactContext ?: throw CodedException("NO_CONTEXT", "App context is not available", null)
      if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.READ_CALL_LOG) != PackageManager.PERMISSION_GRANTED) {
        throw CodedException("NO_PERMISSION", "Call log permission is not granted", null)
      }
      // normalised digits -> the E.164 number the app asked about
      val wanted = HashMap<String, String>()
      val wantedTail = HashMap<String, String>()
      for (n in numbers) {
        val d = normalize(n)
        if (d.length < 8) continue
        wanted[d] = n
        wantedTail[d.takeLast(10)] = n
      }
      val out = ArrayList<Map<String, Any>>()
      if (wanted.isEmpty()) return@AsyncFunction out

      val projection = arrayOf(
        CallLog.Calls._ID,
        CallLog.Calls.NUMBER,
        CallLog.Calls.DATE,
        CallLog.Calls.DURATION,
        CallLog.Calls.TYPE,
      )
      val selection = "${CallLog.Calls.DATE} >= ? AND ${CallLog.Calls.TYPE} = ?"
      val args = arrayOf(sinceMs.toLong().toString(), CallLog.Calls.OUTGOING_TYPE.toString())
      ctx.contentResolver.query(CallLog.Calls.CONTENT_URI, projection, selection, args, "${CallLog.Calls.DATE} DESC")?.use { c ->
        var rows = 0
        while (c.moveToNext() && rows < 500) {
          rows++
          val raw = c.getString(1) ?: continue
          val d = normalize(raw)
          val match = wanted[d] ?: wantedTail[d.takeLast(10)] ?: continue
          out.add(
            mapOf(
              "id" to c.getLong(0).toString(),
              "number" to match,
              "date" to c.getLong(2).toDouble(),
              "duration" to c.getLong(3).toInt(),
              "type" to c.getInt(4),
            ),
          )
        }
      }
      out
    }
  }

  /** Digits only, Indian numbers expanded to 91XXXXXXXXXX. */
  private fun normalize(raw: String): String {
    val trimmed = raw.trim()
    var d = trimmed.filter { it.isDigit() }
    if (trimmed.startsWith("00")) d = d.removePrefix("00")
    if (d.length == 11 && d.startsWith("0")) d = "91" + d.drop(1)
    if (d.length == 10) d = "91$d"
    return d
  }
}
