import {activityReporter} from './virtual-activity.mjs'
let report
// Keep local play usable if the sign-in SDK is unavailable.
import('./career-auth.mjs').then(({watch})=>{report=activityReporter(watch)}).catch(()=>{})
export function completed(kind){void report?.(kind)}
