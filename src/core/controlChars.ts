/** Shared checks for control characters in untrusted text.
 *
 * Using explicit code-point scans keeps validators readable and avoids
 * embedding control ranges in regex literals, which `no-control-regex`
 * rightly treats as a smell.
 */

/** Whether the value contains a C0 control character, optionally including DEL. */
export function hasControlChars(value: string, includeDel = false): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || (includeDel && code === 0x7f)) return true;
  }
  return false;
}

/** Whether the value contains a C0 control other than tab, LF or CR.
 * XML 1.0 permits those three whitespace controls in character data. */
export function hasDisallowedXmlControls(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f && code !== 0x09 && code !== 0x0a && code !== 0x0d)
      return true;
  }
  return false;
}
