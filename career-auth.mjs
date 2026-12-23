import {initializeApp} from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-app.js'
import {getAuth,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-auth.js'

const app=initializeApp({
  apiKey:'AIzaSyBo60NLj-UzZ2RlM_Z_YFtUBbGUSm4fUvY',
  authDomain:'ochecrew.firebaseapp.com',projectId:'ochecrew',
  appId:'1:431060381379:web:c61c2422628e0719653c76'
})
const auth=getAuth(app)
export const watch=callback=>onAuthStateChanged(auth,callback)
