import { useState } from 'react';
import { Cloud } from 'lucide-react';
import { signInWithExistingGoogleAccount } from '../services/firebase/googleAuthService.js';

export default function GoogleAccess({auth, ready}) {
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  async function login() {
    setBusy(true);
    setError('');
    try {
      await signInWithExistingGoogleAccount({auth});
    } catch (err) {
      if (err.code !== 'auth/popup-closed-by-user') {
        setError(err.code === 'auth/popup-blocked'
          ? 'Hãy cho phép cửa sổ bật lên rồi đăng nhập lại.'
          : 'Không thể đăng nhập Google. Hãy kiểm tra kết nối và thử lại.');
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="min-h-screen grid place-items-center bg-[#0B1227] p-5 text-white">
      <section className="w-full max-w-sm rounded-3xl border border-white/10 bg-[#172440] p-8 shadow-xl">
        <Cloud size={34} className="mb-6 text-violet-300" />
        <h1 className="text-2xl font-black">FinanceHub</h1>
        <p className="mt-3 mb-6 text-sm text-slate-300 leading-relaxed">Dùng cùng tài khoản Google trên máy tính và điện thoại để mở sổ thu chi của bạn.</p>
        <button disabled={!ready || busy} onClick={login} className="w-full rounded-2xl bg-white text-slate-900 font-bold p-4 disabled:opacity-60">
          {!ready ? 'Đang kiểm tra tài khoản…' : busy ? 'Đang đăng nhập…' : 'Đăng nhập bằng Google'}
        </button>
        {error && <p className="mt-4 text-sm text-rose-300" role="alert">{error}</p>}
      </section>
    </main>
  );
}
