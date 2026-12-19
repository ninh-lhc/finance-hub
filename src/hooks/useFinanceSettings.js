import { useEffect, useState } from 'react';
import { onSnapshot } from 'firebase/firestore';
import { decodeJarSettings } from '../logic/sixJars.js';

export default function useFinanceSettings({ user, getDocRef, syncCode }) {
  const [categories, setCategories] = useState({
    INCOME: ['Lương', 'Thưởng', 'Đầu tư', 'Số dư đầu kỳ', 'Thu nợ/Hoàn ứng'],
    EXPENSE: ['Ăn uống', 'Di chuyển', 'Mua sắm', 'Giải trí', 'Hóa đơn', 'Chi hộ']
  });
  const [wallets, setWallets] = useState(['Tiền mặt', 'Ví ngân hàng', 'Thẻ tín dụng']);
  const [walletBalances, setWalletBalances] = useState({});
  const [jarConfig, setJarConfig] = useState(null);

  useEffect(() => {
    if (!user) return;
    const unsubSettings = onSnapshot(
      getDocRef('settings', 'general'),
      (docSnap) => {
        const data = docSnap.data();
        setJarConfig({ source: getDocRef, settings: decodeJarSettings(data?.sixJars, data?.categories?.EXPENSE) });
        if (docSnap.exists()) {
          if (data.categories) setCategories(data.categories);
          if (data.wallets) setWallets(data.wallets);
          if (data.walletBalances) setWalletBalances(data.walletBalances);
        }
      },
      (err) => console.error("Lỗi tải cấu hình:", err)
    );
    return () => unsubSettings();
  }, [user, syncCode, getDocRef]);

  const sixJars = jarConfig?.source === getDocRef ? jarConfig.settings : null;
  return { categories, wallets, walletBalances, sixJars };
}
