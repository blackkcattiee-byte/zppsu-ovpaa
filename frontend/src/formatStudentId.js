export function formatStudentId(value) {
  return String(value ?? '').replace(/^DEMO-/i, 'ZPPSU-');
}
