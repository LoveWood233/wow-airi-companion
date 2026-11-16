/** Reads the deployer's public analytics destination. No client secret belongs in a frontend build. */
export function getOpenpanelConfig() {
  return {
    apiUrl: import.meta.env.VITE_OPENPANEL_API_URL?.trim() || '',
    clientId: import.meta.env.VITE_OPENPANEL_CLIENT_ID?.trim() || '',
  }
}
