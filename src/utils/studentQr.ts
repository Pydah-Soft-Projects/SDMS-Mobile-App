import { STATIC_BASE_URL } from '../config/env';

/**
 * Generates the exact same QR URL used by the web ID card (`DigitalStudentCard.jsx`):
 * - Uses `student.qrCode` if explicitly provided by backend
 * - Otherwise `${WEB_ORIGIN}/qr/${qrToken}` (or `encodeURIComponent(admissionNo)`)
 */
export function getStudentIdQrValue(student: any): string {
  const studObj = student || {};
  if (studObj.qrCode) return String(studObj.qrCode);

  const webOrigin = String(
    process.env.EXPO_PUBLIC_WEB_URL || STATIC_BASE_URL || 'https://sdms.pydah.edu.in'
  ).replace(/\/+$/, '');

  const customData =
    typeof studObj.student_data === 'string'
      ? (() => {
          try {
            return JSON.parse(studObj.student_data);
          } catch {
            return {};
          }
        })()
      : studObj.student_data || {};

  const qrToken =
    studObj.qr_token ||
    studObj.qrToken ||
    customData.qr_token ||
    customData.qrToken ||
    '';

  const admissionNo =
    studObj.admission_number ||
    studObj.admission_no ||
    studObj.pin_no ||
    customData.admission_number ||
    customData.PIN ||
    '';

  if (qrToken) {
    return `${webOrigin}/qr/${qrToken}`;
  }
  if (admissionNo) {
    return `${webOrigin}/qr/${encodeURIComponent(String(admissionNo).trim())}`;
  }
  return webOrigin;
}
