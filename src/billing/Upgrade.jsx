export default function Upgrade({ children }) {
  return <div className="card stack no-print" role="status"><p>{children}</p><a className="btn btn-primary" href="/billing">See plans</a></div>
}
