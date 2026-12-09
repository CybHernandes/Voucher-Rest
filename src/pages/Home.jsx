import React, { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Plus, LogOut } from "lucide-react";
import VoucherForm from "@/components/voucher/VoucherForm";
import VoucherTable from "@/components/voucher/VoucherTable";
import ExpiringSoonBanner from "@/components/voucher/ExpiringSoonBanner";
import MetricCards from "@/components/voucher/MetricCards";
import { getEffectiveStatus, isExpiringSoon, todayISO } from "@/lib/voucherUtils";
import { authClient } from '@/api/authClient';

const createInitialVouchers = () => [
  {
    id: "v-1",
    nome: "Voucher Aniversário",
    tipo: "Comum",
    valor: 150,
    data_emitida: todayISO(),
    data_vencimento: "2026-10-20",
    status: "ativo",
  },
  {
    id: "v-2",
    nome: "Desconto de Boas-vindas",
    tipo: "Evento",
    valor: 80,
    data_emitida: "2026-09-01",
    data_vencimento: "2026-09-25",
    status: "ativo",
  },
  {
    id: "v-3",
    nome: "Cliente VIP",
    tipo: "Serviço",
    valor: 320,
    data_emitida: "2026-08-10",
    data_vencimento: "2026-09-15",
    status: "resgatado",
  },
  {
    id: "v-4",
    nome: "Promoção de encerramento",
    tipo: "Comum",
    valor: 200,
    data_emitida: "2026-07-01",
    data_vencimento: "2026-07-20",
    status: "cancelado",
  },
];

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

  useEffect(() => {
    const loadVouchers = async () => {
      try {
        const payload = await apiRequest('/api/vouchers');
        setVouchers(payload.vouchers || []);
      } catch {
        setVouchers(createInitialVouchers());
      }
    };

    loadVouchers();
  }, []);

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

        {!dismissedBanner && expiringSoon.length > 0 && (
          <ExpiringSoonBanner vouchers={expiringSoon} onDismiss={() => setDismissedBanner(true)} />
        )}

        <MetricCards vouchers={vouchers} />

        <div className="grid gap-6 xl:grid-cols-[360px_1fr]">
          <VoucherForm onCreate={handleCreate} />

          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold uppercase tracking-[0.2em] text-stone-500">Fluxo</p>
                <h2 className="mt-1 text-2xl font-bold text-stone-900">Vouchers</h2>
              </div>

              <Button onClick={() => window.location.assign('/')} className="rounded-lg bg-amber-600 text-white hover:bg-amber-700">
                <Plus className="mr-2 h-4 w-4" />
                Novo voucher
              </Button>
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
      </div>
    </div>
  );
}
