import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Plus, LogOut } from "lucide-react";
import VoucherForm from "@/components/voucher/VoucherForm";
import VoucherTable from "@/components/voucher/VoucherTable";
import ExpiringSoonBanner from "@/components/voucher/ExpiringSoonBanner";
import MetricCards from "@/components/voucher/MetricCards";
import { getEffectiveStatus, isExpiringSoon } from "@/lib/voucherUtils";
import { authClient } from '@/api/authClient';

const apiRequest = async (path, options = {}) => {
  const response = await fetch(path, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  const payload = response.headers.get('content-type')?.includes('application/json')
    ? await response.json()
    : null;

  if (!response.ok) {
    const error = /** @type {Error & { status: number; data?: unknown }} */ (
      new Error(payload?.message || 'Request failed')
    );
    error.status = response.status;
    error.data = payload;
    throw error;
  }

  return payload;
};

export default function Home() {
  const [vouchers, setVouchers] = useState([]);
  const [filter, setFilter] = useState("todos");
  const [search, setSearch] = useState("");
  const [dismissedBanner, setDismissedBanner] = useState(false);
  const [voucherActionError, setVoucherActionError] = useState("");
  const [logoutError, setLogoutError] = useState("");
  const [isLoadingVouchers, setIsLoadingVouchers] = useState(true);
  const [voucherLoadError, setVoucherLoadError] = useState("");

  const loadVouchers = useCallback(async () => {
    setIsLoadingVouchers(true);
    setVoucherLoadError("");

    try {
      const payload = await apiRequest('/api/vouchers');
      if (!Array.isArray(payload?.vouchers)) {
        throw new Error('Invalid voucher response');
      }
      setVouchers(payload.vouchers);
    } catch (error) {
      console.error('Failed to load vouchers:', error);
      if (error?.status === 401) {
        setVoucherLoadError('Sua sessão expirou. Saia e entre novamente.');
      } else if (error?.status === 403) {
        setVoucherLoadError('Sua conta não tem permissão para consultar vouchers. Fale com um administrador.');
      } else {
        setVoucherLoadError('Não foi possível carregar os vouchers. Verifique a conexão e tente novamente.');
      }
    } finally {
      setIsLoadingVouchers(false);
    }
  }, []);

  useEffect(() => {
    loadVouchers();
  }, [loadVouchers]);

  const filteredVouchers = useMemo(() => {
    const normalized = search.toLowerCase();

    return vouchers.filter((voucher) => {
      const status = getEffectiveStatus(voucher);
      const matchesFilter = filter === "todos" ? true : status === filter;
      const matchesSearch =
        !normalized ||
        voucher.nome?.toLowerCase().includes(normalized) ||
        voucher.tipo?.toLowerCase().includes(normalized) ||
        String(voucher.valor).includes(normalized);

      return matchesFilter && matchesSearch;
    });
  }, [filter, search, vouchers]);

  const expiringSoon = useMemo(
    () => vouchers.filter((voucher) => isExpiringSoon(voucher)),
    [vouchers]
  );

  const handleCreate = async (payload) => {
    try {
      const response = await apiRequest('/api/vouchers', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      setVouchers((current) => [response.voucher, ...current]);
    } catch (error) {
      console.error('Failed to create voucher:', error);
    }
  };

  const handleResgatar = async (voucher) => {
    setVoucherActionError("");

    try {
      await apiRequest(`/api/vouchers/${voucher.id}/redeem`, {
        method: 'POST',
      });

      setVouchers((current) =>
        current.map((item) => item.id === voucher.id ? { ...item, status: 'resgatado' } : item)
      );
    } catch (error) {
      setVoucherActionError(error.message || 'Não foi possível resgatar o voucher.');
    }
  };

  const handleCancelar = async (voucher) => {
    setVoucherActionError("");

    try {
      await apiRequest(`/api/vouchers/${voucher.id}/cancel`, {
        method: 'POST',
      });

      setVouchers((current) =>
        current.map((item) => item.id === voucher.id ? { ...item, status: 'cancelado' } : item)
      );
    } catch (error) {
      setVoucherActionError(error.message || 'Não foi possível cancelar o voucher.');
    }
  };

  const handleLogout = async () => {
    setLogoutError("");
    try {
      await authClient.logout();
    } catch (error) {
      setLogoutError(error.message || 'Não foi possível encerrar a sessão.');
    }
  };

  return (
    <div className="min-h-screen bg-stone-50 p-4 md:p-6">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="rounded-[1rem] border border-stone-200 bg-white p-5 shadow-sm">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-amber-600">Voucher Rest</p>
              <h1 className="mt-3 text-3xl font-bold text-stone-900">Dashboard</h1>
            </div>

            <div className="flex items-center gap-3">
              <Button onClick={() => window.location.assign('/admin')} variant="outline" className="rounded-lg">
                Administração
              </Button>
              <Button onClick={() => window.location.assign('/credenciais')} variant="outline" className="rounded-lg">
                Credenciais
              </Button>
              <Button onClick={handleLogout} variant="outline" className="rounded-lg border-stone-300 text-stone-700">
                <LogOut className="mr-2 h-4 w-4" />
                Sair
              </Button>
            </div>
          </div>
        </header>

        {logoutError ? (
          <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {logoutError}
          </div>
        ) : null}

        {isLoadingVouchers ? (
          <div role="status" className="rounded-md border border-stone-200 bg-white px-4 py-6 text-center text-sm text-stone-600">
            Carregando vouchers...
          </div>
        ) : voucherLoadError ? (
          <div role="alert" className="flex flex-col gap-3 rounded-md border border-red-200 bg-red-50 px-4 py-4 text-sm text-red-700 sm:flex-row sm:items-center sm:justify-between">
            <p>{voucherLoadError}</p>
            <Button type="button" variant="outline" onClick={loadVouchers}>
              Tentar novamente
            </Button>
          </div>
        ) : (
          <>
            {!dismissedBanner && expiringSoon.length > 0 && (
              <ExpiringSoonBanner vouchers={expiringSoon} onDismiss={() => setDismissedBanner(true)} />
            )}

            <MetricCards vouchers={vouchers} />

            <div className="grid gap-6 xl:grid-cols-[360px_1fr]">
              <VoucherForm onCreate={handleCreate} />

              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                </div>

                {voucherActionError ? (
                  <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                    {voucherActionError}
                  </div>
                ) : null}

                <VoucherTable
                  vouchers={filteredVouchers}
                  filter={filter}
                  onFilterChange={setFilter}
                  search={search}
                  onSearchChange={setSearch}
                  onResgatar={handleResgatar}
                  onCancelar={handleCancelar}
                />
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
