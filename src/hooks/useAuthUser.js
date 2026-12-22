import { useEffect, useState } from 'react';
import { onIdTokenChanged } from 'firebase/auth';
import { auth } from '../services/firebase/config.js';

export default function useAuthUser() {
  const [user, setUser] = useState(null);
  const [authInitialized, setAuthInitialized] = useState(false);

  useEffect(() => {
    let version = 0;
    const stop = onIdTokenChanged(auth, async account => {
      const ticket = ++version;
      if (!account || account.isAnonymous || !account.providerData.some(p => p.providerId === 'google.com')) {
        setUser(null);
        setAuthInitialized(true);
        return;
      }
      const token = await account.getIdTokenResult().catch(() => null);
      if (ticket !== version) return;
      setUser(token?.signInProvider === 'google.com' ? account : null);
      setAuthInitialized(true);
    });
    return () => { version++; stop(); };
  }, []);

  return { user, authInitialized };
}
