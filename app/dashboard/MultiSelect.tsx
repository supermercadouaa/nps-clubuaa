'use client';

import { useState, type ReactNode } from 'react';
import { Check, ChevronsUpDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator,
} from '@/components/ui/command';
import { cn } from '@/lib/utils';

export type MultiOption = { value: string; label: string; count?: number; dot?: string };

/** Selector múltiple (shadcn Popover + Command). Vacío = "todas". */
export default function MultiSelect({
  icon, allLabel, pluralLabel, options, selected, onChange, searchPlaceholder, className,
}: {
  icon?: ReactNode;
  allLabel: string;
  pluralLabel: string;
  options: MultiOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  searchPlaceholder?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);

  const toggle = (v: string) =>
    onChange(selected.includes(v) ? selected.filter(x => x !== v) : [...selected, v]);

  const label = selected.length === 0 ? allLabel
    : selected.length === 1 ? (options.find(o => o.value === selected[0])?.label ?? selected[0])
    : `${selected.length} ${pluralLabel}`;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          role="combobox"
          aria-expanded={open}
          className={cn(
            'h-9 justify-between gap-2 bg-background font-normal text-xs',
            selected.length > 0 && 'border-primary/40 bg-primary/5 text-primary',
            className,
          )}
        >
          <span className="flex items-center gap-2 truncate">
            {icon}
            <span className="truncate">{label}</span>
          </span>
          <ChevronsUpDown className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-0" align="start">
        <Command>
          {options.length > 6 && <CommandInput placeholder={searchPlaceholder ?? 'Buscar...'} className="h-9 text-xs" />}
          <CommandList>
            <CommandEmpty className="py-4 text-center text-xs text-muted-foreground">Sin resultados</CommandEmpty>
            <CommandGroup>
              <CommandItem onSelect={() => onChange([])} className="text-xs">
                <Check className={cn('h-3.5 w-3.5', selected.length === 0 ? 'opacity-100 text-primary' : 'opacity-0')} />
                {allLabel}
              </CommandItem>
            </CommandGroup>
            <CommandSeparator />
            <CommandGroup>
              {options.map(o => (
                <CommandItem key={o.value} value={`${o.label} ${o.value}`} onSelect={() => toggle(o.value)} className="text-xs">
                  <Check className={cn('h-3.5 w-3.5', selected.includes(o.value) ? 'opacity-100 text-primary' : 'opacity-0')} />
                  {o.dot && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: o.dot }} />}
                  <span className="flex-1 truncate">{o.label}</span>
                  {o.count != null && <span className="tabular-nums text-muted-foreground">{o.count}</span>}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
