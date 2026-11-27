import { Link } from 'react-router';

export default function NotFound() {
  return (
    <div className="frame" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div className="panel" style={{ maxWidth: 440, textAlign: 'center', alignItems: 'center' }}>
        <img src="/codifykit-icon-black.svg" alt="" width={48} height={48} />
        <h1 style={{ fontSize: 28, fontWeight: 500 }}>Page not found</h1>
        <p className="muted">That link doesn’t go anywhere. Check the address or go back to the start.</p>
        <Link to="/" className="btn-primary" style={{ width: '100%' }}>
          Go to the dashboard
        </Link>
      </div>
    </div>
  );
}
