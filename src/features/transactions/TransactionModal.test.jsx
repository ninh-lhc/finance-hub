import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import TransactionModal from './TransactionModal.jsx';
import { categoryHint, expensePrompt, suggestExpenses } from '../../logic/expenseSuggestions.js';

const categories = ['Ăn uống', 'Ăn ngoài', 'Thiết bị', 'Điện tử', 'Gia dụng', 'Hóa đơn', 'Mua sắm',
  'Di chuyển', 'Trí tuệ nhân tạo', 'Chi hộ', 'Trả tiền thu hộ', 'Dụng cụ', 'Con Cái', 'Học tập'];

it.each([
  ['Mua máy in', 'Thiết bị'], ['mua may hut bui', 'Gia dụng'], ['ĐỔ XĂNG 50.000', 'Di chuyển'],
  ['an sang', 'Ăn uống'], ['ChatGPT tháng 12', 'Trí tuệ nhân tạo'], ['tiền điện tháng 12/2026', 'Hóa đơn'],
  ['chi hộ tiền điện', 'Chi hộ'], ['Trả lại tiền thu hộ', 'Trả tiền thu hộ'], ['Học phí cho con', 'Con Cái'],
])('suggests an existing expense category for %s', (note, expected) => {
  expect(suggestExpenses(note, categories)[0]).toBe(expected);
});

it('offers the most specific available category and explains similar choices', () => {
  expect(suggestExpenses('Mua máy in', categories)).toEqual(['Thiết bị']);
  expect(suggestExpenses('mua máy in', ['Điện tử', 'Mua sắm'])).toEqual(['Điện tử']);
  expect(suggestExpenses('Nồi cơm điện', categories)).toEqual(['Gia dụng']);
  expect(suggestExpenses('tiền điện thoại', categories)).toEqual(['Hóa đơn']);
  expect(suggestExpenses('mua điện thoại', categories)).toEqual(['Điện tử']);
  expect(suggestExpenses('Mua máy in', ['Gia dụng'])).toEqual([]);
  expect(suggestExpenses('mua', categories)).toEqual([]);
  expect(suggestExpenses('', categories)).toEqual([]);
  expect(categoryHint('Ăn ngoài')).toContain('nhà hàng');
  expect(categoryHint('Ăn uống')).toContain('thường ngày');
});

it('shows actionable suggestions only for expenses and preserves the selected category', () => {
  const render = type => renderToStaticMarkup(<TransactionModal formData={{ type, category: 'Ăn uống', note: 'Mua máy in' }}
    categories={{ EXPENSE: categories, INCOME: ['Lương'] }} wallets={['Agribank']} walletBalances={{}} goals={[]} />);
  const html = render('EXPENSE');
  expect(html).toContain('Gợi ý danh mục');
  expect(html).toContain('Phân biệt danh mục');
  expect(html).toContain('Bữa ăn thường ngày');
  expect(html).toContain('ăn lẩu hoặc đi ăn cuối tuần');
  expect(html).toContain('Thiết bị</span>');
  expect(html).toContain('Máy móc phục vụ công việc');
  expect(html).toContain('value="Ăn uống" selected');
  expect(render('INCOME')).not.toContain('Gợi ý danh mục');
  expect(render('TRANSFER')).not.toContain('Gợi ý danh mục');
});

const personalCategories = [...categories, 'Phần mềm', 'Phụ kiện', 'Ebook', 'Game', 'Thực phẩm', 'Đóng góp',
  'Du lịch', 'Phim ảnh', 'Đi chơi', 'Lễ Tết', 'Đám tiệc'];

it.each([
  ['Chi tiền học cho con', 'Con Cái'], ['đi BHX', 'Thực phẩm'], ['Mua trái cây', 'Thực phẩm'],
  ['Uống nước', 'Ăn uống'], ['Mua ebook 400k', 'Ebook'], ['Gia hạn AI', 'Trí tuệ nhân tạo'],
  ['Gia hạn phần mềm', 'Phần mềm'], ['Nạp game', 'Game'], ['Đóng quỹ cơ quan', 'Đóng góp'],
  ['ăn uống cuối tuần', 'Ăn ngoài'], ['Đi chơi cuối tuần', 'Đi chơi'], ['Đi xem phim CGV', 'Phim ảnh'],
  ['Đi đám tiệc', 'Đám tiệc'], ['Sắm Tết', 'Lễ Tết'], ['Mua máy móc', 'Thiết bị'],
  ['Đi du lịch hè', 'Du lịch'], ['Mua sạc điện thoại trên Shopee', 'Phụ kiện'], ['Nồi cơm TikTok', 'Gia dụng'],
])('classifies %s by purpose', (note, expected) => {
  expect(suggestExpenses(note, personalCategories)[0]).toBe(expected);
});

it('distinguishes fund movements from contributions and asks for the product on marketplaces', () => {
  for (const note of ['Trả lại vô quỹ khẩn cấp', 'Gửi tiết kiệm']) {
    expect(suggestExpenses(note, personalCategories)).toEqual([]);
    expect(expensePrompt(note, [])).toContain('chức năng quỹ');
  }
  expect(expensePrompt('Mua hàng trên TikTok', ['Mua sắm'])).toContain('Thêm tên món');
  expect(expensePrompt('Máy in Shopee', ['Thiết bị'])).toBe('');
});
