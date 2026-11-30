import { Link } from 'react-router-dom';

export default function ForgotPassword() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-6 text-center">
          <p className="text-sm font-medium uppercase tracking-[0.18em] text-slate-500">Voucher Rest</p>
          <h1 className="mt-3 text-3xl font-bold text-slate-900">Recuperar senha</h1>
          <p className="mt-2 text-sm text-slate-600">
            A recuperação por e-mail não está configurada neste aplicativo.
          </p>
        </div>

        <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
          <p>Para redefinir uma senha durante o desenvolvimento local:</p>
          <code className="mt-2 block font-mono">npm run reset:local-password</code>
          <p className="mt-2">Execute o comando no terminal do projeto e siga as instruções.</p>
        </div>

        <p className="mt-6 text-center text-sm text-slate-600">
          <Link to="/login" className="font-semibold text-slate-900 underline-offset-4 hover:underline">
            Voltar para login
          </Link>
        </p>
      </div>
    </div>
  );
}
