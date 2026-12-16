/**
 * ServicosPage — CRUD de serviços do salão.
 */
import { useState, useMemo } from "react";
import { useStoreVersion } from "@/hooks/useStoreVersion";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Plus, Pencil, Trash2, Scissors, Clock, DollarSign, Package } from "lucide-react";
import { servicesStore, servicePackagesStore, type Service, type ServicePackage } from "@/features/servicos";

const COLORS = ["#ec4899", "#8b5cf6", "#06b6d4", "#10b981", "#f59e0b", "#ef4444", "#3b82f6", "#84cc16", "#f97316", "#6366f1"];

interface ServiceForm {
  name: string; description: string; durationMinutes: number;
  price: string; materialCostPercent: string; color: string; active: boolean;
  commissionMode: "cost_first";
}

interface PackageForm {
  name: string;
  description: string;
  serviceIds: number[];
  discount: string;
  active: boolean;
}

const defaultPackageForm = (): PackageForm => ({
  name: "", description: "", serviceIds: [], discount: "", active: true,
});

const defaultForm = (): ServiceForm => ({
  name: "", description: "", durationMinutes: 60, price: "", materialCostPercent: "0", color: COLORS[0], active: true,
  commissionMode: "cost_first",
});

export default function ServicosPage() {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<ServiceForm>(defaultForm());
  const [loading, setLoading] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [packageModalOpen, setPackageModalOpen] = useState(false);
  const [editingPackageId, setEditingPackageId] = useState<number | null>(null);
  const [packageForm, setPackageForm] = useState<PackageForm>(defaultPackageForm());
  const [packageLoading, setPackageLoading] = useState(false);
  const storeVersion = useStoreVersion();

  const services = useMemo(() => servicesStore.list(false), [refreshKey, storeVersion]);
  const packages = useMemo(() => servicePackagesStore.list(false), [refreshKey, storeVersion]);

  const openCreate = () => { setEditingId(null); setForm(defaultForm()); setModalOpen(true); };

  const openEdit = (svc: Service) => {
    setEditingId(svc.id);
    setForm({
      name: svc.name, description: svc.description ?? "",
      durationMinutes: svc.durationMinutes,
      price: String(svc.price.toFixed(2)),
      materialCostPercent: String(svc.materialCostPercent ?? 0),
      color: svc.color, active: svc.active,
      commissionMode: "cost_first",
    });
    setModalOpen(true);
  };

  const openCreatePackage = () => {
    setEditingPackageId(null);
    setPackageForm(defaultPackageForm());
    setPackageModalOpen(true);
  };

  const openEditPackage = (pkg: ServicePackage) => {
    setEditingPackageId(pkg.id);
    setPackageForm({
      name: pkg.name,
      description: pkg.description ?? "",
      serviceIds: pkg.serviceIds,
      discount: pkg.discount != null ? String(pkg.discount) : "",
      active: pkg.active,
    });
    setPackageModalOpen(true);
  };

  const togglePackageService = (serviceId: number) => {
    setPackageForm(current => ({
      ...current,
      serviceIds: current.serviceIds.includes(serviceId)
        ? current.serviceIds.filter(id => id !== serviceId)
        : [...current.serviceIds, serviceId],
    }));
  };

  const handlePackageSubmit = async () => {
    if (!packageForm.name.trim()) { toast.error("Nome do pacote é obrigatório"); return; }
    if (packageForm.serviceIds.length === 0) { toast.error("Selecione pelo menos um serviço"); return; }
    const discount = packageForm.discount.trim() ? parseFloat(packageForm.discount) : null;
    if (discount != null && (Number.isNaN(discount) || discount < 0)) { toast.error("Desconto inválido"); return; }
    setPackageLoading(true);
    try {
      const payload = {
        name: packageForm.name.trim(),
        description: packageForm.description.trim() || null,
        serviceIds: packageForm.serviceIds,
        discount,
        active: packageForm.active,
      };
      if (editingPackageId) {
        await servicePackagesStore.update(editingPackageId, payload);
        toast.success("Pacote atualizado!");
      } else {
        await servicePackagesStore.create(payload);
        toast.success("Pacote criado!");
      }
      setPackageModalOpen(false);
      setRefreshKey(k => k + 1);
    } catch (error: any) {
      toast.error(error?.message ?? "Erro ao salvar pacote");
    } finally {
      setPackageLoading(false);
    }
  };

  const handleDeletePackage = async (pkg: ServicePackage) => {
    if (!confirm(`Remover o pacote "${pkg.name}"?`)) return;
    try {
      await servicePackagesStore.delete(pkg.id);
      toast.success("Pacote removido");
      setRefreshKey(k => k + 1);
    } catch (error: any) {
      toast.error(error?.message ?? "Erro ao remover pacote");
    }
  };

  const packageServices = (pkg: ServicePackage) => pkg.serviceIds
    .map(id => services.find(service => service.id === id))
    .filter((service): service is Service => Boolean(service));

  const handleSubmit = async () => {
    if (!form.name.trim()) { toast.error("Nome é obrigatório"); return; }
    if (!form.price || isNaN(parseFloat(form.price))) { toast.error("Preço inválido"); return; }
    setLoading(true);
    try {
      const payload: Omit<Service, "id" | "createdAt"> = {
        name: form.name.trim(), description: form.description || null,
        durationMinutes: form.durationMinutes, price: parseFloat(form.price),
        materialCostPercent: parseFloat(form.materialCostPercent) || 0,
        color: form.color, active: form.active,
        commissionMode: "cost_first",
      };
      if (editingId) {
        await servicesStore.update(editingId, payload);
        toast.success("Serviço atualizado!");
      } else {
        await servicesStore.create(payload);
        toast.success("Serviço cadastrado!");
      }
      setModalOpen(false);
      setRefreshKey(k => k + 1);
    } catch (error: any) {
      toast.error(error?.message ?? "Erro ao salvar");
    } finally { setLoading(false); }
  };

  const handleDeactivate = async (svc: Service) => {
    if (!confirm(`Desativar "${svc.name}"?`)) return;
    try {
      await servicesStore.update(svc.id, { active: false });
      toast.success("Serviço desativado");
      setRefreshKey(k => k + 1);
    } catch { toast.error("Erro ao desativar serviço"); }
  };

  return (
    <div className="p-4 md:p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold">Serviços</h2>
          <p className="text-sm text-muted-foreground">{services.filter(s => s.active).length} ativos · {packages.filter(pkg => pkg.active).length} pacotes ativos</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={openCreatePackage} className="gap-2 text-xs">
            <Package className="w-3.5 h-3.5" />Novo Pacote
          </Button>
          <Button onClick={openCreate} className="gap-2 text-xs">
            <Plus className="w-3.5 h-3.5" />Novo Serviço
          </Button>
        </div>
      </div>

      {packages.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2"><Package className="w-4 h-4 text-primary" /><h3 className="font-semibold">Pacotes fixos</h3></div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {packages.map(pkg => {
              const included = packageServices(pkg);
              const total = included.reduce((sum, service) => sum + service.price, 0);
              return (
                <Card key={pkg.id} className={`border-primary/20 bg-primary/5 ${!pkg.active ? "opacity-50" : ""}`}>
                  <CardContent className="pt-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div><h3 className="font-semibold text-sm">{pkg.name}</h3>{pkg.description && <p className="text-xs text-muted-foreground mt-1">{pkg.description}</p>}</div>
                      <div className="flex gap-1 shrink-0">
                        <Button variant="ghost" size="icon" className="w-7 h-7" onClick={() => openEditPackage(pkg)}><Pencil className="w-3.5 h-3.5" /></Button>
                        <Button variant="ghost" size="icon" className="w-7 h-7 text-destructive hover:text-destructive" onClick={() => handleDeletePackage(pkg)}><Trash2 className="w-3.5 h-3.5" /></Button>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1">{included.map(service => <Badge key={service.id} variant="secondary" className="text-[10px]">{service.name}</Badge>)}</div>
                    <div className="flex items-center justify-between text-xs"><span className="text-muted-foreground">{included.length} serviços · R$ {total.toFixed(2)}</span>{!pkg.active && <Badge variant="secondary" className="text-[10px]">Inativo</Badge>}</div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      {services.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <Scissors className="w-12 h-12 mx-auto mb-4 opacity-30" />
          <p className="text-lg font-medium">Nenhum serviço cadastrado</p>
          <p className="text-sm mt-1">Clique em "Novo Serviço" para começar</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {services.map(svc => (
            <Card key={svc.id} className={`border-border bg-card/50 overflow-hidden ${!svc.active ? "opacity-50" : ""}`}>
              <div className="h-1.5" style={{ backgroundColor: svc.color }} />
              <CardContent className="pt-4 space-y-3">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-3 h-3 rounded-full" style={{ backgroundColor: svc.color }} />
                    <h3 className="font-semibold text-sm">{svc.name}</h3>
                  </div>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="icon" className="w-7 h-7" onClick={() => openEdit(svc)}>
                      <Pencil className="w-3.5 h-3.5" />
                    </Button>
                    {svc.active && (
                      <Button variant="ghost" size="icon" className="w-7 h-7 text-destructive hover:text-destructive" onClick={() => handleDeactivate(svc)}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
                {svc.description && <p className="text-xs text-muted-foreground">{svc.description}</p>}
                <div className="flex items-center gap-4">
                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Clock className="w-3 h-3" />{svc.durationMinutes} min
                  </div>
                  <div className="flex items-center gap-1 text-sm font-bold text-primary">
                    <DollarSign className="w-3.5 h-3.5" />R$ {svc.price.toFixed(2)}
                  </div>
                  {svc.materialCostPercent > 0 && (
                    <div className="flex items-center gap-1 text-xs text-amber-400">
                      <span>Custo mat.: {svc.materialCostPercent}%</span>
                    </div>
                  )}
                  {!svc.active && <Badge variant="secondary" className="text-[10px] ml-auto">Inativo</Badge>}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Modal de pacote */}
      <Dialog open={packageModalOpen} onOpenChange={v => !v && setPackageModalOpen(false)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{editingPackageId ? "Editar Pacote" : "Novo Pacote"}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1"><Label>Nome do pacote *</Label><Input value={packageForm.name} onChange={e => setPackageForm(p => ({ ...p, name: e.target.value }))} placeholder="Ex.: Corte completo" /></div>
            <div className="space-y-1"><Label>Descrição</Label><Textarea value={packageForm.description} onChange={e => setPackageForm(p => ({ ...p, description: e.target.value }))} placeholder="Descrição opcional" rows={2} /></div>
            <div className="space-y-2"><Label>Serviços incluídos *</Label><div className="max-h-48 overflow-y-auto space-y-1 rounded-md border border-border p-2">{services.filter(service => service.active).map(service => <button key={service.id} type="button" onClick={() => togglePackageService(service.id)} className={`w-full flex items-center justify-between rounded-md px-2.5 py-2 text-left text-sm transition-colors ${packageForm.serviceIds.includes(service.id) ? "bg-primary/15 text-primary" : "hover:bg-secondary"}`}><span>{service.name}</span><span className="text-xs text-muted-foreground">R$ {service.price.toFixed(2)}</span></button>)}</div><p className="text-[10px] text-muted-foreground">O pacote usará o preço e a duração atuais de cada serviço.</p></div>
            <div className="space-y-1"><Label>Desconto opcional (R$)</Label><Input type="number" min="0" step="0.01" value={packageForm.discount} onChange={e => setPackageForm(p => ({ ...p, discount: e.target.value }))} placeholder="Sem desconto" /></div>
            {editingPackageId && <div className="flex items-center gap-2"><Switch checked={packageForm.active} onCheckedChange={v => setPackageForm(p => ({ ...p, active: v }))} /><Label>Pacote ativo</Label></div>}
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setPackageModalOpen(false)} disabled={packageLoading}>Cancelar</Button><Button onClick={handlePackageSubmit} disabled={packageLoading}>{packageLoading ? "Salvando..." : editingPackageId ? "Salvar" : "Criar Pacote"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal */}
      <Dialog open={modalOpen} onOpenChange={v => !v && setModalOpen(false)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{editingId ? "Editar Serviço" : "Novo Serviço"}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1">
              <Label>Nome *</Label>
              <Input value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} placeholder="Nome do serviço" />
            </div>
            <div className="space-y-1">
              <Label>Descrição</Label>
              <Textarea value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} placeholder="Descrição do serviço" rows={2} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Duração (min)</Label>
                <Input type="number" min="5" step="5" value={form.durationMinutes} onChange={e => setForm(p => ({ ...p, durationMinutes: parseInt(e.target.value) || 60 }))} />
              </div>
              <div className="space-y-1">
                <Label>Preço (R$) *</Label>
                <Input type="number" min="0" step="0.01" value={form.price} onChange={e => setForm(p => ({ ...p, price: e.target.value }))} placeholder="0.00" />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Custo de material (%)</Label>
              <Input type="number" min="0" max="100" step="0.5" value={form.materialCostPercent} onChange={e => setForm(p => ({ ...p, materialCostPercent: e.target.value }))} placeholder="0" />
            </div>
            <div className="space-y-1">
              <Label>Regra de Comissão</Label>
              <div className="rounded-md border border-primary/30 bg-primary/10 px-3 py-2 text-sm font-medium">
                Compartilhar Custos (Preço − Custo do material) × %
              </div>
              <p className="text-[10px] text-muted-foreground mt-1">
                O custo de material é deduzido do valor do serviço antes de calcular a comissão do profissional.
              </p>
            </div>
            <div className="space-y-2">
              <Label>Cor</Label>
              <div className="flex gap-2 flex-wrap">
                {COLORS.map(c => (
                  <button key={c} type="button" onClick={() => setForm(p => ({ ...p, color: c }))}
                    className={`w-8 h-8 rounded-full border-2 transition-all ${form.color === c ? "border-white scale-110 shadow-lg" : "border-transparent"}`}
                    style={{ backgroundColor: c }} />
                ))}
              </div>
            </div>
            {editingId && (
              <div className="flex items-center gap-2">
                <Switch checked={form.active} onCheckedChange={v => setForm(p => ({ ...p, active: v }))} />
                <Label>Serviço ativo</Label>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setModalOpen(false)} disabled={loading}>Cancelar</Button>
            <Button onClick={handleSubmit} disabled={loading}>
              {loading ? "Salvando..." : editingId ? "Salvar" : "Cadastrar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
