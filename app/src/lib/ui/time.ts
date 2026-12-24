/** Request-time clock for server components (keeps Date.now out of render code). */
export const nowMs = () => Date.now();
