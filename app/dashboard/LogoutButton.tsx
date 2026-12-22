'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function LogoutButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleLogout() {
    setLoading(true);
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/dashboard/login');
  }

  return (
    <Button
      size="sm"
      variant="ghost"
      onClick={handleLogout}
      disabled={loading}
      className="h-8 text-xs text-white hover:bg-white/15 hover:text-white"
    >
      <LogOut />
      <span className="hidden sm:inline">{loading ? 'Saliendo…' : 'Salir'}</span>
    </Button>
  );
}
