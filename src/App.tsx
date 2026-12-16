import Present from './Present'
import Student from './Student'

if (new URLSearchParams(location.search).has('reset')) {
  localStorage.removeItem('shenkar-poll:local')
  history.replaceState(null, '', location.pathname)
}

export default function App() {
  return location.pathname.startsWith('/present') ? <Present /> : <Student />
}
