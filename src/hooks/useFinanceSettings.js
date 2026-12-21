import { useEffect, useState } from 'react';
import { onSnapshot } from 'firebase/firestore';
import { decodeJarSettings, withJarCategories } from '../logic/sixJars.js';

export default function useFinanceSettings({ user, getDocRef, syncCode }) {
  const [categories, setCategories] = useState({
    INCOME: ['Lương', 'Thưởng', 'Đầu tư', 'Số dư đầu kỳ', 'Thu nợ/Hoàn ứng', 'Thu hộ', 'Hoa hồng', 'Hoàn chi cá nhân', 'Hoàn tiền mua hàng'],
    EXPENSE: ['Ăn uống', 'Di chuyển', 'Mua sắm', 'Giải trí', 'Hóa đơn', 'Chi hộ', 'Trả tiền thu hộ']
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
        const stored = data?.categories;
        const expenses = data?.sixJars && (data.sixJars.assignmentVersion || 1) < 4
          ? withJarCategories(stored?.EXPENSE || []) : stored?.EXPENSE;
        setJarConfig({ source: getDocRef, settings: decodeJarSettings(data?.sixJars, expenses) });
        if (docSnap.exists()) {
          if (stored) setCategories({ ...stored,
            INCOME: [...new Set([...(stored.INCOME || []), 'Thu nợ/Hoàn ứng', 'Thu hộ', 'Hoa hồng', 'Hoàn chi cá nhân', 'Hoàn tiền mua hàng'])],
            EXPENSE: [...new Set([...(expenses || []), 'Chi hộ', 'Trả tiền thu hộ'])],
          });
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
