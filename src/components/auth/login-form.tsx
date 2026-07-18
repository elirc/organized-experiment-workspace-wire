"use client";

import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";

import { useLogin } from "@/hooks/useAuth";

type LoginValues = {
  email: string;
  password: string;
};

export function LoginForm() {
  const router = useRouter();
  const login = useLogin();
  const form = useForm<LoginValues>({
    defaultValues: {
      email: "alex@example.com",
      password: "Password123!"
    }
  });

  return (
    <form
      className="space-y-4 rounded-3xl bg-panel p-8 shadow-panel"
      onSubmit={form.handleSubmit(async (values) => {
        await login.mutateAsync(values);
        router.refresh();
        router.push("/");
      })}
    >
      <div>
        <p className="text-sm uppercase tracking-[0.2em] text-ember">Workspace Wire</p>
        <h1 className="mt-3 text-3xl font-semibold text-ink">Sign in to the learning workspace</h1>
      </div>

      <label className="block space-y-2">
        <span className="text-sm font-medium text-ink">Email</span>
        <input
          className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3"
          {...form.register("email")}
        />
      </label>

      <label className="block space-y-2">
        <span className="text-sm font-medium text-ink">Password</span>
        <input
          type="password"
          className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3"
          {...form.register("password")}
        />
      </label>

      {login.error ? <p className="text-sm text-red-700">{login.error.message}</p> : null}

      <button
        type="submit"
        disabled={login.isPending}
        className="w-full rounded-2xl bg-accent px-4 py-3 font-medium text-white"
      >
        {login.isPending ? "Signing in..." : "Sign in"}
      </button>
    </form>
  );
}
