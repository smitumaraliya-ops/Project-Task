export function log(step: string, data?: any) {
  console.log(
    `[${new Date().toISOString()}] ${step}`,
    data ? JSON.stringify(data, null, 2) : ''
  )
}
