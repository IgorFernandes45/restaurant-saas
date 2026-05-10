'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export function usePlatformAuthGuard() {
  const router = useRouter();

  useEffect(() => {
    const token = localStorage.getItem('platformToken');

    if (!token) {
      router.replace('/login');
    }
  }, [router]);
}
