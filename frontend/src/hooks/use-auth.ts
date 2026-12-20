"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useEffect } from "react";
import { authApi } from "@/lib/api";
import { ApiError } from "@/lib/api/types";
import { useAuthStore } from "@/store/auth-store";
import type { LoginInput, RegisterInput } from "@/lib/validation";

export const ME_QUERY_KEY = ["auth", "me"] as const;

/** Session state from the API; mirrors into the zustand store for the header. */
export function useMe() {
  const query = useQuery({
    queryKey: ME_QUERY_KEY,
    queryFn: authApi.me,
    retry: false,
    staleTime: 5 * 60_000,
  });
  const setUser = useAuthStore((s) => s.setUser);

  useEffect(() => {
    if (query.data) setUser(query.data);
  }, [query.data, setUser]);

  useEffect(() => {
    if (query.error instanceof ApiError && query.error.status === 401) {
      setUser(null);
    }
  }, [query.error, setUser]);

  return query;
}

export function useLogin() {
  const queryClient = useQueryClient();
  const setUser = useAuthStore((s) => s.setUser);
  return useMutation({
    mutationFn: (input: LoginInput) => authApi.login(input),
    onSuccess: (user) => {
      setUser(user);
      queryClient.setQueryData(ME_QUERY_KEY, user);
    },
  });
}

export function useRegister() {
  const queryClient = useQueryClient();
  const setUser = useAuthStore((s) => s.setUser);
  return useMutation({
    mutationFn: (input: RegisterInput) => authApi.register(input),
    onSuccess: (user) => {
      setUser(user);
      queryClient.setQueryData(ME_QUERY_KEY, user);
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  const setUser = useAuthStore((s) => s.setUser);
  return useMutation({
    mutationFn: () => authApi.logout(),
    onError: () => toast.error("Could not sign out. Please try again."),
    onSuccess: () => {
      setUser(null);
      queryClient.removeQueries({predicate:q=>q.queryKey[0]!=="auth"});
      queryClient.setQueryData(ME_QUERY_KEY,null); // signed-out data must not linger
    },
  });
}
