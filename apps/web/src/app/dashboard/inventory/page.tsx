'use client';
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Package, Plus, AlertTriangle, Clock, Search, RefreshCw, TrendingDown, TrendingUp } from 'lucide-react';
import { Button, Input, Select, Textarea, Card, CardHeader, CardTitle, CardContent, Badge, PageLoader, EmptyState } from '@/components/ui';
import { cn } from '@/lib/utils';
import apiClient, { extractError } from '@/lib/api-client';

interface InventoryItem {
  id: string; name: string; genericName?: string; category: string;
  potency?: string; form?: string; quantity: number; minStockLevel: number;
  sellingPrice?: number; manufacturer?: string; sku?: string; unit: string;
  nearestExpiry?: string; nearestExpiryBatch?: string;
}

const addItemSchema = z.object({
  name: z.string().min(1, 'Required'),
  genericName: z.string().optional(),
  category: z.string().default('HOMEOPATHIC_REMEDY'),
  potency: z.string().optional(),
  form: z.string().optional(),
  unit: z.string().default('unit'),
  quantity: z.coerce.number().min(0).default(0),
  minStockLevel: z.coerce.number().min(0).default(10),
  purchasePrice: z.coerce.number().optional(),
  sellingPrice: z.coerce.number().optional(),
  manufacturer: z.string().optional(),
  notes: z.string().optional(),
});

const stockUpdateSchema = z.object({
  type: z.enum(['PURCHASE', 'SALE', 'ADJUSTMENT', 'RETURN', 'EXPIRY_WRITE_OFF']),
  quantity: z.coerce.number().min(0.01, 'Required'),
  unitPrice: z.coerce.number().optional(),
  batchNumber: z.string().optional(),
  expiryDate: z.string().optional(),
  reference: z.string().optional(),
  notes: z.string().optional(),
});

const CATEGORIES = [
  { value: 'HOMEOPATHIC_REMEDY', label: 'Homeopathic Remedy' },
  { value: 'AYURVEDIC_HERB', label: 'Ayurvedic Herb' },
  { value: 'AYURVEDIC_FORMULATION', label: 'Ayurvedic Formulation' },
  { value: 'BIOCHEMIC', label: 'Biochemic' },
  { value: 'MOTHER_TINCTURE', label: 'Mother Tincture' },
  { value: 'PATENT_MEDICINE', label: 'Patent Medicine' },
];

function AddItemModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(addItemSchema) });
  const create = useMutation({
    mutationFn: async (data: z.infer<typeof addItemSchema>) => { await apiClient.post('/inventory', data); },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['inventory'] }); toast.success('Item added'); onClose(); },
    onError: (err) => toast.error(extractError(err)),
  });
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-background rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b sticky top-0 bg-background">
          <h2 className="font-semibold text-lg">Add Inventory Item</h2>
          <button onClick={onClose} className="p-1.5 hover:bg-muted rounded text-muted-foreground">✕</button>
        </div>
        <form onSubmit={handleSubmit(d => create.mutate(d))} className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Input label="Medicine name" error={errors.name?.message} required {...register('name')} className="col-span-2" />
            <Input label="Generic name" {...register('genericName')} />
            <Select label="Category" options={CATEGORIES} {...register('category')} />
            <Input label="Potency" placeholder="30C, 200C, Q..." {...register('potency')} />
            <Input label="Form" placeholder="Globules, Drops, Tablet" {...register('form')} />
            <Input label="Initial stock" type="number" placeholder="50" {...register('quantity')} />
            <Input label="Min stock alert level" type="number" placeholder="10" {...register('minStockLevel')} />
            <Input label="Purchase price (₹)" type="number" {...register('purchasePrice')} />
            <Input label="Selling price (₹)" type="number" {...register('sellingPrice')} />
            <Input label="Manufacturer" {...register('manufacturer')} />
            <Input label="Unit" placeholder="unit, ml, gm" {...register('unit')} />
          </div>
          <Textarea label="Notes" rows={2} {...register('notes')} />
          <div className="flex gap-3 pt-2">
            <Button type="button" variant="outline" className="flex-1" onClick={onClose}>Cancel</Button>
            <Button type="submit" className="flex-1" loading={create.isPending}>Add to Inventory</Button>
          </div>
        </form>
      </div>
    </div>
  );
}

function StockUpdateModal({ item, onClose }: { item: InventoryItem; onClose: () => void }) {
  const qc = useQueryClient();
  const { register, handleSubmit, watch, formState: { errors } } = useForm({ resolver: zodResolver(stockUpdateSchema) });
  const updateStock = useMutation({
    mutationFn: async (data: z.infer<typeof stockUpdateSchema>) => { await apiClient.post(`/inventory/${item.id}/stock`, data); },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['inventory'] }); toast.success('Stock updated'); onClose(); },
    onError: (err) => toast.error(extractError(err)),
  });

  const txType = watch('type');
  const showBatchFields = ['PURCHASE', 'RETURN'].includes(txType);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-background rounded-2xl shadow-xl w-full max-w-md">
        <div className="flex items-center justify-between p-5 border-b">
          <div>
            <h2 className="font-semibold">Update Stock</h2>
            <p className="text-sm text-muted-foreground">{item.name} · Current: {item.quantity} {item.unit}</p>
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-muted rounded text-muted-foreground">✕</button>
        </div>
        <form onSubmit={handleSubmit(d => updateStock.mutate(d))} className="p-5 space-y-4">
          <Select label="Transaction type" options={[
            { value: 'PURCHASE', label: '📦 Purchase (Add stock)' },
            { value: 'SALE', label: '💊 Sale (Reduce stock)' },
            { value: 'ADJUSTMENT', label: '🔧 Adjustment' },
            { value: 'RETURN', label: '↩ Return' },
            { value: 'EXPIRY_WRITE_OFF', label: '🗑 Expiry write-off' },
          ]} required {...register('type')} />
          <Input label="Quantity" type="number" step="0.01" placeholder="10" error={errors.quantity?.message} required {...register('quantity')} />
          <Input label="Unit price (₹)" type="number" step="0.01" placeholder="Optional" {...register('unitPrice')} />
          {showBatchFields && (
            <div className="grid grid-cols-2 gap-3 p-3 bg-muted/30 rounded-lg border border-dashed">
              <Input label="Batch number" placeholder="e.g. BT-2026-001" {...register('batchNumber')} />
              <Input label="Expiry date" type="date" {...register('expiryDate')} />
            </div>
          )}
          <Input label="Reference (Bill no., etc.)" {...register('reference')} />
          <Textarea label="Notes" rows={2} {...register('notes')} />
          <div className="flex gap-3 pt-2">
            <Button type="button" variant="outline" className="flex-1" onClick={onClose}>Cancel</Button>
            <Button type="submit" className="flex-1" loading={updateStock.isPending}>Update Stock</Button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function InventoryPage() {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null);

  const { data: summary } = useQuery({
    queryKey: ['inventory', 'summary'],
    queryFn: async () => { const r = await apiClient.get('/inventory/summary'); return r.data.data as { totalItems: number; lowStock: number; expiringSoon: number; totalValue: number }; },
  });

  const { data: alerts } = useQuery({
    queryKey: ['inventory', 'alerts'],
    queryFn: async () => {
      const [low, expiry] = await Promise.all([
        apiClient.get('/inventory/alerts/low-stock'),
        apiClient.get('/inventory/alerts/expiry'),
      ]);
      return { lowStock: low.data.data as InventoryItem[], expiringSoon: expiry.data.data as InventoryItem[] };
    },
  });

  const { data: itemsData, isLoading, refetch } = useQuery({
    queryKey: ['inventory', 'items', search, category],
    queryFn: async () => { const r = await apiClient.get('/inventory', { params: { search: search || undefined, category: category || undefined, limit: 50 } }); return r.data as { data: InventoryItem[]; meta: { total: number } }; },
  });

  const items = itemsData?.data ?? [];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Inventory</h1>
          <p className="text-muted-foreground text-sm">{summary?.totalItems ?? 0} items in stock</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => refetch()}><RefreshCw className="h-4 w-4" /></Button>
          <Button onClick={() => setShowAdd(true)}><Plus className="h-4 w-4" /> Add Item</Button>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Total Items', value: summary?.totalItems ?? 0, icon: Package, color: 'text-blue-600', bg: 'bg-blue-50' },
          { label: 'Low Stock', value: summary?.lowStock ?? 0, icon: TrendingDown, color: 'text-orange-600', bg: 'bg-orange-50' },
          { label: 'Expiring Soon', value: summary?.expiringSoon ?? 0, icon: Clock, color: 'text-red-600', bg: 'bg-red-50' },
          { label: 'Stock Value', value: `₹${((summary?.totalValue ?? 0) / 100).toLocaleString('en-IN')}`, icon: TrendingUp, color: 'text-green-600', bg: 'bg-green-50' },
        ].map(s => (
          <div key={s.label} className={cn('rounded-xl p-4 flex items-center gap-3', s.bg)}>
            <s.icon className={cn('h-8 w-8 flex-shrink-0', s.color)} />
            <div>
              <p className={cn('text-xl font-bold', s.color)}>{s.value}</p>
              <p className={cn('text-xs font-medium', s.color)}>{s.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Alerts */}
      {(alerts?.lowStock?.length ?? 0) > 0 && (
        <Card className="border-orange-200 bg-orange-50">
          <CardHeader className="pb-2"><CardTitle className="text-sm flex items-center gap-2 text-orange-700"><AlertTriangle className="h-4 w-4" />Low Stock Alert — {alerts?.lowStock?.length} items</CardTitle></CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {alerts?.lowStock?.map(item => (
                <span key={item.id} className="text-xs bg-white border border-orange-200 text-orange-700 px-2 py-1 rounded-lg">
                  {item.name} — <strong>{item.quantity}</strong> {item.unit}
                </span>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Filters + table */}
      <Card>
        <CardContent className="p-4">
          <div className="flex gap-3 flex-col sm:flex-row">
            <Input className="flex-1" placeholder="Search medicines..." leftIcon={<Search className="h-4 w-4" />} value={search} onChange={e => setSearch(e.target.value)} />
            <Select options={CATEGORIES} placeholder="All categories" value={category} onChange={e => setCategory(e.target.value)} className="w-full sm:w-48" />
          </div>
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        {isLoading ? <PageLoader /> : items.length === 0 ? (
          <EmptyState icon={Package} title="No items found" description="Add medicines to your inventory"
            action={<Button onClick={() => setShowAdd(true)}><Plus className="h-4 w-4" />Add Item</Button>} />
        ) : (
          <table className="w-full">
            <thead className="bg-muted/50">
              <tr>
                {['Medicine', 'Potency/Form', 'Category', 'Stock', 'Min Level', 'Nearest Expiry', 'Actions'].map(h => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map(item => {
                const isLow = item.quantity <= item.minStockLevel;
                const isExpiring = item.nearestExpiry && new Date(item.nearestExpiry) <= new Date(Date.now() + 30 * 86400000);
                return (
                  <tr key={item.id} className="border-b hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <p className="text-sm font-medium">{item.name}</p>
                      {item.genericName && <p className="text-xs text-muted-foreground">{item.genericName}</p>}
                    </td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">{[item.potency, item.form].filter(Boolean).join(' · ') || '—'}</td>
                    <td className="px-4 py-3"><Badge variant="secondary" className="text-[10px]">{item.category.replace(/_/g, ' ')}</Badge></td>
                    <td className="px-4 py-3">
                      <span className={cn('font-semibold text-sm', isLow ? 'text-orange-600' : 'text-foreground')}>
                        {item.quantity} {item.unit}
                      </span>
                      {isLow && <Badge variant="warning" className="ml-2 text-[9px]">Low</Badge>}
                    </td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">{item.minStockLevel}</td>
                    <td className="px-4 py-3">
                      {item.nearestExpiry ? (
                        <div>
                          <span className={cn('text-sm', isExpiring ? 'text-red-600 font-medium' : 'text-muted-foreground')}>
                            {new Date(item.nearestExpiry).toLocaleDateString('en-IN')}
                            {isExpiring && <Badge variant="destructive" className="ml-1 text-[9px]">Soon</Badge>}
                          </span>
                          {item.nearestExpiryBatch && <p className="text-[10px] text-muted-foreground">Batch: {item.nearestExpiryBatch}</p>}
                        </div>
                      ) : <span className="text-sm text-muted-foreground">—</span>}
                    </td>
                    <td className="px-4 py-3">
                      <Button size="sm" variant="outline" onClick={() => setSelectedItem(item)}>Update Stock</Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      {showAdd && <AddItemModal onClose={() => setShowAdd(false)} />}
      {selectedItem && <StockUpdateModal item={selectedItem} onClose={() => setSelectedItem(null)} />}
    </div>
  );
}
