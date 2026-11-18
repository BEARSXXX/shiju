declare module 'virtual:shiju-offline-data' {
  const data: {cases:Record<string,import('./engine').CasePack>; limits:import('./engine').Limits}
  export default data
}
