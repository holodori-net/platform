/** Whether the display settings panel is open: the account menu opens it too. */
export function useSettingsOpen() {
  return useState('settings-open', () => false);
}
