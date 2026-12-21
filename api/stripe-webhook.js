import {receive} from '../server/pro-events.mjs'
export default {fetch(request){return receive(request)}}
