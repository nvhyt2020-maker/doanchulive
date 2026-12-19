import { useState, type FormEvent } from 'react';
import { ArrowLeft, Shield } from 'lucide-react';
import { verifyAdminCredentials } from '../services/dataRepository';
import type { SyncStatus } from '../types/game';

interface AdminLoginProps {
  onSuccess: (status: SyncStatus) => void;
  onBack: () => void;
}

/**
 * Intentionally renders clean empty inputs with zero placeholders or credential hints.
 */
export function AdminLogin({ onSuccess, onBack }: AdminLoginProps) {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!phone.trim() || !password) {
      setError('Vui lòng nhập đầy đủ thông tin đăng nhập.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await verifyAdminCredentials(phone, password);
      if (result.valid) {
        onSuccess(result.status);
      } else {
        setError('Thông tin đăng nhập không chính xác.');
      }
    } catch {
      setError('Không thể kiểm tra đăng nhập lúc này. Vui lòng thử lại.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-md flex-col justify-center px-4 py-12">
      <button
        type="button"
        onClick={onBack}
        className="mb-6 inline-flex w-fit cursor-pointer items-center gap-2 text-sm font-medium text-[#55635F] transition-colors hover:text-[#16211E]"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Quay lại trang chủ</span>
      </button>

      <div className="rounded-2xl border border-[#E2E6E3] bg-white p-8">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EDF4F1] text-[#0F5C47]">
          <Shield className="h-5 w-5" />
        </div>
        <h1 className="mt-5 font-display text-2xl font-bold text-[#16211E]">
          Đăng nhập quản trị
        </h1>

        <form onSubmit={handleSubmit} autoComplete="off" className="mt-6 space-y-5">
          <div>
            <label
              htmlFor="admin-phone"
              className="block text-sm font-medium text-[#16211E]"
            >
              Số điện thoại
            </label>
            <input
              id="admin-phone"
              name="admin-phone"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="mt-2 block w-full rounded-lg border border-[#D4DAD6] bg-white px-3.5 py-2.5 text-base text-[#16211E] transition-colors focus:border-[#0F5C47] focus:outline-none focus:ring-2 focus:ring-[#0F5C47]/20"
            />
          </div>

          <div>
            <label
              htmlFor="admin-password"
              className="block text-sm font-medium text-[#16211E]"
            >
              Mật khẩu
            </label>
            <input
              id="admin-password"
              name="admin-password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-2 block w-full rounded-lg border border-[#D4DAD6] bg-white px-3.5 py-2.5 text-base text-[#16211E] transition-colors focus:border-[#0F5C47] focus:outline-none focus:ring-2 focus:ring-[#0F5C47]/20"
            />
          </div>

          {error && (
            <p role="alert" className="text-sm font-medium text-[#B42318]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full cursor-pointer rounded-lg bg-[#0F5C47] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#0A4636] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? 'Đang kiểm tra...' : 'Đăng nhập'}
          </button>
        </form>
      </div>
    </main>
  );
}
