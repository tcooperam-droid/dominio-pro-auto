/**
 * AgendaPage — Grade de horários por funcionário com drag-and-drop.
 * Design: Glass Dashboard. Adaptado de tRPC para localStorage store.
 * Suporta groupId para agrupar serviços do mesmo cliente.
 */
import { useState, useMemo, useRef, useCallback, useEffect, memo } from "react";
import { useSearch } from "wouter";
import { format, addDays, subDays, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Calendar, CalendarDays, Clock, Link2, Search, Undo2, Redo2, Lock, Trash2 } from "lucide-react";
import { Calendar as CalendarUI } from "@/components/ui/calendar";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import AppointmentModal from "@/components/AppointmentModal";
import { cn } from "@/lib/utils";
import { employeesStore } from "@/features/funcionarios";
import { servicesStore } from "@/features/servicos";
import { appointmentsStore, fetchAllData, TIME_BLOCK_MARKER, isTimeBlock, type Appointment } from "@/features/agenda";

// ─── Constants ────────────────────────────────────────────────────────────────
const HOUR_HEIGHT = 64;
const MIN_COL_WIDTH = 120;

function loadScheduleConfig() {
  try {
    const saved = localStorage.getItem("salon_config");
    if (saved) {
      const c = JSON.parse(saved);
      const startH = parseInt((c.openTime  || "07:00").split(":")[0]);
      const endH   = parseInt((c.closeTime || "21:00").split(":")[0]);
      const snap   = parseInt(c.slotDuration) || 15;
      return {
        START_HOUR:   isNaN(startH) ? 7  : startH,
        END_HOUR:     isNaN(endH)   ? 21 : endH,
        SNAP_MINUTES: isNaN(snap)   ? 15 : snap,
      };
    }
  } catch { /* ignore */ }
  return { START_HOUR: 7, END_HOUR: 21, SNAP_MINUTES: 15 };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function timeToPixels(date: Date, startHour: number): number {
  return (date.getHours() + date.getMinutes() / 60 - startHour) * HOUR_HEIGHT;
}

function durationToPixels(start: Date, end: Date): number {
  return ((end.getTime() - start.getTime()) / 3_600_000) * HOUR_HEIGHT;
}

function snapToGrid(minutes: number, snapMinutes: number): number {
  return Math.round(minutes / snapMinutes) * snapMinutes;
}

const STATUS_BORDER: Record<string, string> = {
  scheduled:   "border-l-blue-400",
  confirmed:   "border-l-emerald-400",
  in_progress: "border-l-amber-400",
  completed:   "border-l-green-400",
  cancelled:   "border-l-red-400",
  no_show:     "border-l-gray-400",
};

function blockReason(appt: Appointment): string {
  return appt.notes?.slice(TIME_BLOCK_MARKER.length).replace(/^\|/, "") || "Horário bloqueado";
}

function TimeBlockModal({
  open, onClose, employees, selectedDate, block, onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  employees: { id: number; name: string }[];
  selectedDate: string;
  block?: Appointment | null;
  onSuccess: () => void;
}) {
  const [employeeId, setEmployeeId] = useState("");
  const [date, setDate] = useState(selectedDate);
  const [start, setStart] = useState("12:00");
  const [end, setEnd] = useState("13:00");
  const [reason, setReason] = useState("Almoço");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setEmployeeId(String(block?.employeeId ?? employees[0]?.id ?? ""));
    setDate(block?.startTime.slice(0, 10) ?? selectedDate);
    setStart(block ? format(new Date(block.startTime), "HH:mm") : "12:00");
    setEnd(block ? format(new Date(block.endTime), "HH:mm") : "13:00");
    setReason(block ? blockReason(block) : "Almoço");
  }, [
    open,
    block?.id,
    block?.employeeId,
    block?.startTime,
    block?.endTime,
    block?.notes,
    selectedDate,
    employees[0]?.id,
  ]);

  const save = async () => {
    if (!employeeId || !date || !start || !end || !reason.trim()) {
      toast.error("Preencha profissional, horário e motivo.");
      return;
    }
    const startDate = new Date(`${date}T${start}:00`);
    const endDate = new Date(`${date}T${end}:00`);
    if (endDate <= startDate) {
      toast.error("O horário final deve ser depois do inicial.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        clientName: `⏸ ${reason.trim()}`,
        clientId: null,
        employeeId: Number(employeeId),
        startTime: startDate.toISOString(),
        endTime: endDate.toISOString(),
        status: "cancelled" as const,
        totalPrice: 0,
        notes: `${TIME_BLOCK_MARKER}|${reason.trim()}`,
        paymentStatus: null,
        groupId: null,
        services: [],
      };
      if (block) await appointmentsStore.update(block.id, payload);
      else await appointmentsStore.create(payload);
      toast.success(block ? "Bloqueio actualizado!" : "Horário reservado!");
      onSuccess();
    } catch (error) {
      console.error(error);
      toast.error("Não foi possível guardar o bloqueio.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!block) return;
    setSaving(true);
    try {
      await appointmentsStore.delete(block.id);
      toast.success("Bloqueio removido.");
      onSuccess();
    } catch {
      toast.error("Não foi possível remover o bloqueio.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={value => !value && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-primary" />
            {block ? "Editar horário reservado" : "Reservar horário"}
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 py-2">
          <div className="grid gap-2">
            <Label>Profissional</Label>
            <Select value={employeeId} onValueChange={setEmployeeId}>
              <SelectTrigger><SelectValue placeholder="Escolha o profissional" /></SelectTrigger>
              <SelectContent>
                {employees.map(employee => (
                  <SelectItem key={employee.id} value={String(employee.id)}>{employee.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="grid gap-2">
              <Label>Data</Label>
              <Input type="date" value={date} onChange={event => setDate(event.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label>Início</Label>
              <Input type="time" value={start} onChange={event => setStart(event.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label>Fim</Label>
              <Input type="time" value={end} onChange={event => setEnd(event.target.value)} />
            </div>
          </div>
          <div className="grid gap-2">
            <Label>Motivo</Label>
            <Input value={reason} onChange={event => setReason(event.target.value)} placeholder="Almoço, médico, compromisso..." />
          </div>
        </div>
        <DialogFooter className="flex-col-reverse sm:flex-row sm:justify-between">
          {block ? (
            <Button variant="destructive" onClick={remove} disabled={saving} className="gap-2">
              <Trash2 className="w-3.5 h-3.5" /> Remover
            </Button>
          ) : <span />}
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose} disabled={saving}>Cancelar</Button>
            <Button onClick={save} disabled={saving}>{saving ? "A guardar..." : "Guardar"}</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── AppointmentBlock ─────────────────────────────────────────────────────────
const LONG_PRESS_MS = 500;

const AppointmentBlock = memo(function AppointmentBlock({
  appt,
  color,
  isGrouped,
  isBlocked,
  onClick,
  onDragStart,
  onResizeStart,
  startHour,
  cardOpacity,
  textContrast,
}: {
  appt: Appointment;
  color: string;
  isGrouped: boolean;
  isBlocked: boolean;
  onClick: () => void;
  onDragStart: (appt: Appointment, y: number, x: number) => void;
  onResizeStart: (appt: Appointment, y: number) => void;
  startHour: number;
  cardOpacity: number;
  textContrast: number;
}) {
  const start  = new Date(appt.startTime);
  const end    = new Date(appt.endTime);
  const top    = timeToPixels(start, startHour);
  const height = Math.max(durationToPixels(start, end), 28);

  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerStart   = useRef<{ y: number; x: number } | null>(null);
  const dragReady      = useRef(false); // long press concluído
  const didDrag        = useRef(false); // drag efetivamente iniciado
  const openedOnPointerUp = useRef(false); // evita o clique sintético duplicado no touch
  const [pressing, setPressing] = useState(false); // feedback visual

  const cancelLongPress = useCallback(() => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    pointerStart.current = null;
    dragReady.current = false;
    setPressing(false);
  }, []);

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.stopPropagation();
    didDrag.current = false;  // zera aqui, não no pointerup
    openedOnPointerUp.current = false;
    dragReady.current = false;
    pointerStart.current = { y: e.clientY, x: e.clientX };
    e.currentTarget.setPointerCapture(e.pointerId);

    if (e.pointerType === "mouse") {
      // Mouse: ativa drag direto ao mover, sem long press
      dragReady.current = true;
    } else {
      // Touch: long press de 500ms com feedback visual
      setPressing(true);
      longPressTimer.current = setTimeout(() => {
        dragReady.current = true;
        setPressing(false);
        if (navigator.vibrate) navigator.vibrate(40);
      }, LONG_PRESS_MS);
    }
  }, []);

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    if (!pointerStart.current) return;
    const dy = e.clientY - pointerStart.current.y;
    const dx = e.clientX - pointerStart.current.x;
    const dist = Math.sqrt(dy * dy + dx * dx);

    // Touch: se mover mais de 10px antes do long press, cancela (vira scroll)
    if (e.pointerType !== "mouse" && !dragReady.current && dist > 10) {
      // Movimento antes do long press é rolagem, não abertura do modal.
      didDrag.current = true;
      cancelLongPress();
      return;
    }

    // Drag ativo — inicia ao mover
    if (dragReady.current && !didDrag.current && dist > 4) {
      didDrag.current = true;
      onDragStart(appt, pointerStart.current.y, pointerStart.current.x);
    }
  }, [appt, onDragStart, cancelLongPress]);

  const handlePointerUp = useCallback((e: React.PointerEvent) => {
    const shouldOpen = !didDrag.current;
    cancelLongPress();
    // Não zera didDrag.current aqui — o onClick do React dispara DEPOIS do pointerup
    // e precisa checar se houve drag. Zeramos no próximo pointerdown.
    // Em telas touch, alguns navegadores não disparam o clique sintético depois
    // de setPointerCapture. Abrimos no pointerup e suprimimos apenas esse clique
    // sintético, mantendo o comportamento de arrastar intacto.
    if (shouldOpen && e.pointerType !== "mouse") {
      openedOnPointerUp.current = true;
      onClick();
    }
  }, [cancelLongPress, onClick]);
  const handleResizePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    // A alça é uma ação de arraste, nunca um clique no agendamento.
    didDrag.current = true;
    openedOnPointerUp.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    onResizeStart(appt, e.clientY);
  }, [appt, onResizeStart]);

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={cancelLongPress}
      onClick={(e) => {
        e.stopPropagation();
        if (openedOnPointerUp.current) {
          openedOnPointerUp.current = false;
          return;
        }
        if (!didDrag.current) onClick();
      }}
      style={{
        position: "absolute",
        top: `${top}px`,
        height: `${height}px`,
        left: "3px",
        right: "3px",
        backgroundColor: color + Math.round(cardOpacity * 255).toString(16).padStart(2, "0"),
        borderLeft: `3px solid ${color}`,
        zIndex: 10,
        touchAction: "none",
        transition: pressing ? "none" : "transform 0.15s, box-shadow 0.15s",
        transform: pressing ? "scale(0.97)" : "scale(1)",
        boxShadow: pressing ? `0 0 0 2px ${color}88` : "none",
      }}
      className={cn(
        "rounded-md px-2 py-1 cursor-grab active:cursor-grabbing select-none overflow-hidden",
        isBlocked && "cursor-pointer border-dashed",
        "hover:brightness-110 transition-all",
        STATUS_BORDER[appt.status] ?? "border-l-gray-400"
      )}
    >
      <div className="flex items-center gap-1">
        {/* Se tem exatamente 1 serviço, mostra o nome do serviço em destaque */}
        {isBlocked ? (
          <p className="text-xs font-semibold truncate flex-1 text-amber-300">
            <Lock className="w-3 h-3 inline mr-1" />
            {blockReason(appt)}
          </p>
        ) : appt.services?.length === 1 ? (
          <p className="text-xs font-semibold truncate flex-1" style={{ color }}>
            {appt.services[0].name}
          </p>
        ) : (
          <p className="text-xs font-semibold truncate flex-1" style={{ color }}>
            {appt.clientName ?? "Sem nome"}
          </p>
        )}
        {isGrouped && (
          <Link2 className="w-2.5 h-2.5 flex-shrink-0 opacity-70" style={{ color }} />
        )}
      </div>
      {/* Nome do cliente (secundário) */}
      {height > 36 && !isBlocked && (
        <p className="text-[10px] truncate leading-tight" style={{ color: `rgba(255,255,255,${textContrast})` }}>
          {appt.clientName ?? "Sem nome"}
        </p>
      )}
      {height > 52 && !isBlocked && (
        <p className="text-xs flex items-center gap-0.5" style={{ color: `rgba(255,255,255,${textContrast})` }}>
          <Clock className="w-2.5 h-2.5" style={{ opacity: Math.min(1, textContrast + 0.1) }} />
          {format(start, "HH:mm")}–{format(end, "HH:mm")}
        </p>
      )}
      {height > 70 && !isBlocked && appt.totalPrice != null && (
        <p className="text-xs" style={{ color: `rgba(255,255,255,${textContrast})` }}>
          R$ {appt.totalPrice.toFixed(2)}
        </p>
      )}
      {!isBlocked && (
        <div
          role="separator"
          aria-label="Ajustar duração do agendamento"
          title="Arraste para ajustar a duração"
          onPointerDown={handleResizePointerDown}
          className="absolute bottom-0 left-0 right-0 h-3 cursor-ns-resize flex items-end justify-center opacity-0 hover:opacity-100 focus:opacity-100"
        >
          <span className="mb-0.5 h-0.5 w-8 rounded-full bg-white/70" />
        </div>
      )}
    </div>
  );
});

// ─── EmployeeColumn ───────────────────────────────────────────────────────────
const EmployeeColumn = memo(function EmployeeColumn({
  employee,
  appointments,
  serviceMap,
  groupIds,
  isDragOver,
  onColumnClick,
  onAppointmentClick,
  onDragStart,
  onResizeStart,
  startHour,
  cardOpacity,
  textContrast,
  totalHours,
  snapMinutes,
}: {
  employee: { id: number; name: string; color: string; photoUrl?: string | null };
  appointments: Appointment[];
  serviceMap: Map<number, { color: string }>;
  groupIds: Set<string>;
  isDragOver: boolean;
  onColumnClick: (empId: number, hour: number, minute: number) => void;
  onAppointmentClick: (appt: Appointment) => void;
  onDragStart: (appt: Appointment, y: number, x: number) => void;
  onResizeStart: (appt: Appointment, y: number) => void;
  startHour: number;
  cardOpacity: number;
  textContrast: number;
  totalHours: number;
  snapMinutes: number;
}) {
  const handleClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const y = e.clientY - rect.top;
    // Calcula os minutos desde o início do dia baseado na posição Y
    const minutesFromStart = (y / HOUR_HEIGHT) * 60;
    // Arredonda para o snap mais próximo
    const snappedMinutes = snapToGrid(minutesFromStart, snapMinutes);
    // Calcula hora e minuto corretamente
    const hour = startHour + Math.floor(snappedMinutes / 60);
    const minute = snappedMinutes % 60;
    onColumnClick(employee.id, hour, minute);
  }, [employee.id, onColumnClick, startHour, snapMinutes]);

  return (
    <div
      className={cn(
        "relative border-l border-border transition-colors",
        isDragOver && "bg-primary/8"
      )}
      style={{ height: `${totalHours * HOUR_HEIGHT}px`, width: `${MIN_COL_WIDTH}px` }}
      onClick={handleClick}
    >
      {Array.from({ length: totalHours }, (_, i) => (
        <div key={i} className="absolute w-full border-t border-border/60"
          style={{ top: `${i * HOUR_HEIGHT}px` }} />
      ))}
      {Array.from({ length: totalHours }, (_, i) => (
        <div key={`h${i}`} className="absolute w-full border-t border-border/20 border-dashed"
          style={{ top: `${i * HOUR_HEIGHT + HOUR_HEIGHT / 2}px` }} />
      ))}
      {/* Linha do horário atual — pointer-events:none para não bloquear cliques */}
      <NowLine startHour={startHour} totalHours={totalHours} />
      {appointments.map(appt => {
        const firstSvcId = appt.services?.[0]?.serviceId;
        const color = firstSvcId
          ? (serviceMap.get(firstSvcId)?.color ?? employee.color)
          : employee.color;
        const isGrouped = !!(appt.groupId && groupIds.has(appt.groupId));
        return (
          <AppointmentBlock
            key={appt.id}
            appt={appt}
            color={color}
            isGrouped={isGrouped}
            isBlocked={isTimeBlock(appt)}
            onClick={() => onAppointmentClick(appt)}
            onDragStart={onDragStart}
            onResizeStart={onResizeStart}
            startHour={startHour}
            cardOpacity={cardOpacity}
            textContrast={textContrast}
          />
        );
      })}
    </div>
  );
});

// ─── useAccentColor — lê a cor de acento do salon_config ─────────────────────
function useAppointmentAppearance(): { cardOpacity: number; textContrast: number } {
  const read = () => {
    try {
      const config = JSON.parse(localStorage.getItem("salon_config") || "{}");
      return {
        cardOpacity: Math.max(0.15, Math.min(0.8, Number(config.appointmentOpacity ?? 0.33))),
        textContrast: Math.max(0.45, Math.min(1, Number(config.appointmentTextContrast ?? 0.8))),
      };
    } catch {
      return { cardOpacity: 0.33, textContrast: 0.8 };
    }
  };
  const [appearance, setAppearance] = useState(read);
  useEffect(() => {
    const onUpdate = () => setAppearance(read());
    window.addEventListener("salon_config_updated", onUpdate);
    return () => window.removeEventListener("salon_config_updated", onUpdate);
  }, []);
  return appearance;
}

function useAccentColor(): string {
  const [accent, setAccent] = useState(() => {
    try {
      const s = localStorage.getItem("salon_config");
      if (s) return JSON.parse(s).accentColor || "#ec4899";
    } catch { /* ignore */ }
    return "#ec4899";
  });
  useEffect(() => {
    const onUpdate = () => {
      try {
        const s = localStorage.getItem("salon_config");
        if (s) setAccent(JSON.parse(s).accentColor || "#ec4899");
      } catch { /* ignore */ }
    };
    window.addEventListener("salon_config_updated", onUpdate);
    return () => window.removeEventListener("salon_config_updated", onUpdate);
  }, []);
  return accent;
}

// ─── NowLine — linha vermelha do horário atual ────────────────────────────────
function NowLine({ startHour, totalHours }: { startHour: number; totalHours: number }) {
  const accent = useAccentColor();
  const [top, setTop] = useState<number | null>(null);

  const calcTop = useCallback(() => {
    const now = new Date();
    const rel = (now.getHours() + now.getMinutes() / 60) - startHour;
    return (rel >= 0 && rel <= totalHours) ? rel * HOUR_HEIGHT : null;
  }, [startHour, totalHours]);

  useEffect(() => {
    setTop(calcTop());
    const id = setInterval(() => setTop(calcTop()), 60_000);
    return () => clearInterval(id);
  }, [calcTop]);

  if (top === null) return null;

  return (
    <div
      style={{
        position: "absolute",
        top: `${top}px`,
        left: 0, right: 0,
        display: "flex",
        alignItems: "center",
        pointerEvents: "none",
        zIndex: 15,
      }}
    >
      <div style={{
        width: 9, height: 9,
        borderRadius: "50%",
        backgroundColor: accent,
        flexShrink: 0,
        marginLeft: -4.5,
        boxShadow: `0 0 0 3px ${accent}44, 0 0 8px ${accent}99`,
      }} />
      <div style={{
        height: 1.5,
        flex: 1,
        background: `linear-gradient(to right, ${accent} 0%, ${accent}55 50%, transparent 100%)`,
      }} />
    </div>
  );
}

// ─── DragGhost ────────────────────────────────────────────────────────────────
function DragGhost({ appt, x, y }: { appt: Appointment; x: number; y: number }) {
  return (
    <div
      style={{
        position: "fixed",
        left: x - 60,
        top: y - 20,
        zIndex: 9999,
        pointerEvents: "none",
        minWidth: 120,
      }}
      className="bg-card border border-primary rounded-md px-3 py-2 shadow-2xl text-sm font-medium opacity-90"
    >
      {appt.clientName ?? "Sem nome"}
    </div>
  );
}

// ─── AgendaPage ───────────────────────────────────────────────────────────────
export default function AgendaPage() {
  const search = useSearch();
  const appointmentAppearance = useAppointmentAppearance();
  const [selectedDate, setSelectedDate]   = useState(() => {
    const params = new URLSearchParams(search);
    const d = params.get("date");
    return d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : format(new Date(), "yyyy-MM-dd");
  });
  const [modalOpen, setModalOpen]         = useState(false);
  const [editingAppt, setEditingAppt]     = useState<Appointment | null>(null);
  const [defaultEmpId, setDefaultEmpId]   = useState<number | undefined>();
  const [defaultHour, setDefaultHour]     = useState(9);
  const [defaultMinute, setDefaultMinute] = useState(0);
  const [groupClientName, setGroupClientName] = useState<string | undefined>();
  const [groupId, setGroupId]             = useState<string | undefined>();
  const [refreshKey, setRefreshKey]       = useState(0);
  const [blockModalOpen, setBlockModalOpen] = useState(false);
  const [editingBlock, setEditingBlock] = useState<Appointment | null>(null);

  // ── Undo / Redo ──────────────────────────────────────────────────────────
  const undoStack     = useRef<Appointment[][]>([]);
  const redoStack     = useRef<Appointment[][]>([]);
  const pendingSnap   = useRef<Appointment[] | null>(null);
  const [historyVer, setHistoryVer] = useState(0); // força re-render dos botões

  // Captura snapshot antes de uma acção (drag ou modal)
  const capturePending = useCallback(() => {
    pendingSnap.current = appointmentsStore.list({ date: selectedDate });
    redoStack.current = [];
    setHistoryVer(v => v + 1);
  }, [selectedDate]);

  // Confirma snapshot após acção bem-sucedida
  const commitSnapshot = useCallback(() => {
    if (!pendingSnap.current) return;
    undoStack.current.push(pendingSnap.current);
    if (undoStack.current.length > 30) undoStack.current.shift();
    pendingSnap.current = null;
    setHistoryVer(v => v + 1);
  }, []);

  // Descarta snapshot pendente (acção cancelada / falhou)
  const discardPending = useCallback(() => {
    pendingSnap.current = null;
  }, []);

  const [undoLoading, setUndoLoading] = useState(false);

  const handleUndo = useCallback(async () => {
    const snapshot = undoStack.current.pop();
    if (!snapshot) return;
    const current = appointmentsStore.list({ date: selectedDate });
    redoStack.current.push(current);
    setUndoLoading(true);
    try {
      await appointmentsStore.restoreForDate(selectedDate, snapshot);
      setRefreshKey(k => k + 1);
    } catch { toast.error("Erro ao desfazer"); }
    finally { setUndoLoading(false); setHistoryVer(v => v + 1); }
  }, [selectedDate]);

  const handleRedo = useCallback(async () => {
    const snapshot = redoStack.current.pop();
    if (!snapshot) return;
    const current = appointmentsStore.list({ date: selectedDate });
    undoStack.current.push(current);
    setUndoLoading(true);
    try {
      await appointmentsStore.restoreForDate(selectedDate, snapshot);
      setRefreshKey(k => k + 1);
    } catch { toast.error("Erro ao refazer"); }
    finally { setUndoLoading(false); setHistoryVer(v => v + 1); }
  }, [selectedDate]);

  // Limpa histórico ao mudar de dia
  useEffect(() => {
    undoStack.current = [];
    redoStack.current = [];
    pendingSnap.current = null;
    setHistoryVer(v => v + 1);
  }, [selectedDate]);

  // Atalhos de teclado Ctrl+Z / Ctrl+Y
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "z" && !e.shiftKey) {
        e.preventDefault();
        if (undoStack.current.length > 0) handleUndo();
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === "y" || (e.key === "z" && e.shiftKey))) {
        e.preventDefault();
        if (redoStack.current.length > 0) handleRedo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleUndo, handleRedo]);

  // Escutar evento do agente IA e outras atualizações do store
  useEffect(() => {
    const onStoreUpdate = async () => {
      // Rebusca dados do Supabase para garantir que o cache está atualizado
      try { await fetchAllData(); } catch { /* ignorar */ }
      setRefreshKey(k => k + 1);
    };
    window.addEventListener("store_updated", onStoreUpdate);
    window.addEventListener("appointments_updated", onStoreUpdate);
    return () => {
      window.removeEventListener("store_updated", onStoreUpdate);
      window.removeEventListener("appointments_updated", onStoreUpdate);
    };
  }, []);

  // Horários/slots dinâmicos vindos de Configurações
  const [schedCfg, setSchedCfg] = useState(loadScheduleConfig);
  const { START_HOUR, END_HOUR, SNAP_MINUTES } = schedCfg;
  const TOTAL_HOURS = END_HOUR - START_HOUR;

  useEffect(() => {
    const onUpdate = () => setSchedCfg(loadScheduleConfig());
    window.addEventListener("salon_config_updated", onUpdate);
    return () => window.removeEventListener("salon_config_updated", onUpdate);
  }, []);

  // Drag state
  const [dragging, setDragging]           = useState<Appointment | null>(null);
  const [dragPos, setDragPos]             = useState({ x: 0, y: 0 });
  const [dragOverEmpId, setDragOverEmpId] = useState<number | null>(null);
  const [resizing, setResizing] = useState<{
    appt: Appointment;
    startY: number;
    originalEndTime: string;
    lastEndTime: string;
  } | null>(null);
  const dragStartY   = useRef(0);
  const dragStartX   = useRef(0);
  const dragOffsetY  = useRef(0); // offset do toque dentro do bloco arrastado
  const gridRef     = useRef<HTMLDivElement>(null);

  const handleResizeStart = useCallback((appt: Appointment, y: number) => {
    capturePending();
    setResizing({
      appt,
      startY: y,
      originalEndTime: appt.endTime,
      lastEndTime: appt.endTime,
    });
  }, [capturePending]);

  const employees = useMemo(() => employeesStore.list(true), [refreshKey]);
  const appointments = useMemo(() => appointmentsStore.list({ date: selectedDate }), [selectedDate, refreshKey]);
  const servicesData = useMemo(() => servicesStore.list(true), [refreshKey]);

  const serviceMap = useMemo(
    () => new Map(servicesData.map(s => [s.id, { color: s.color }])),
    [servicesData]
  );

  const apptsByEmployee = useMemo(() =>
    employees.reduce((acc, emp) => {
      acc[emp.id] = appointments.filter(a => a.employeeId === emp.id);
      return acc;
    }, {} as Record<number, Appointment[]>),
    [employees, appointments]
  );

  // Detect real groups (groupId appearing in 2+ appointments)
  const groupIds = useMemo(() => {
    const counts: Record<string, number> = {};
    appointments.forEach(a => {
      if (a.groupId) counts[a.groupId] = (counts[a.groupId] ?? 0) + 1;
    });
    return new Set(
      Object.entries(counts).filter(([, v]) => v > 1).map(([k]) => k)
    );
  }, [appointments]);

  const currentDate   = useMemo(() => parseISO(selectedDate), [selectedDate]);
  const formattedDate = format(currentDate, "EEEE, d 'de' MMMM 'de' yyyy", { locale: ptBR });

  // ── Find employee column at X ─────────────────────────────────────────────
  const getEmpAtX = useCallback((clientX: number): number | null => {
    if (!gridRef.current) return null;
    const cols = Array.from(gridRef.current.querySelectorAll<HTMLElement>("[data-emp-id]"));
    for (let i = 0; i < cols.length; i++) {
      const rect = cols[i].getBoundingClientRect();
      if (clientX >= rect.left && clientX <= rect.right) {
        return parseInt(cols[i].dataset.empId ?? "0", 10);
      }
    }
    return null;
  }, []);

  // ── Global pointer events while dragging ──────────────────────────────────
  useEffect(() => {
    if (!dragging) return;

    const onMove = (e: PointerEvent) => {
      setDragPos({ x: e.clientX, y: e.clientY });
      setDragOverEmpId(getEmpAtX(e.clientX));
    };

    const onUp = async (e: PointerEvent) => {
      if (!dragging) return;

      try {
        const targetEmpId = getEmpAtX(e.clientX);
        if (!targetEmpId) {
          setDragging(null);
          setDragOverEmpId(null);
          return;
        }

        const rect = gridRef.current?.querySelector<HTMLElement>(`[data-emp-id="${targetEmpId}"]`)?.getBoundingClientRect();
        if (!rect) {
          setDragging(null);
          setDragOverEmpId(null);
          return;
        }

        // Subtrai o offset interno para alinhar ao topo do bloco, não ao dedo
        const y = e.clientY - rect.top - dragOffsetY.current;
        // Calcula os minutos desde o início do dia baseado na posição Y
        const minutesFromStart = (y / HOUR_HEIGHT) * 60;
        // Arredonda para o snap mais próximo
        const snappedMinutes = snapToGrid(minutesFromStart, SNAP_MINUTES);
        // Calcula hora e minuto corretamente
        const hour = START_HOUR + Math.floor(snappedMinutes / 60);
        const minute = snappedMinutes % 60;

        const newStart = new Date(currentDate);
        newStart.setHours(hour, minute, 0, 0);
        const duration = (new Date(dragging.endTime).getTime() - new Date(dragging.startTime).getTime()) / 1000 / 60;
        const newEnd = new Date(newStart.getTime() + duration * 60_000);

        // Captura snapshot ANTES de mover (para undo)
        capturePending();

        // Atualiza cache local imediatamente
        appointmentsStore.updateLocal(dragging.id, {
          employeeId: targetEmpId,
          startTime: newStart.toISOString(),
          endTime: newEnd.toISOString(),
        });
        setRefreshKey(k => k + 1);

        // Persiste no Supabase em background
        try {
          await appointmentsStore.move(dragging.id, targetEmpId, newStart.toISOString(), newEnd.toISOString());
          commitSnapshot();
          toast.success("Agendamento reagendado!");
        } catch {
          discardPending();
          toast.error("Erro ao mover — revertendo");
          // Reverte: restaura posição original no cache
          appointmentsStore.updateLocal(dragging.id, {
            employeeId: dragging.employeeId,
            startTime: dragging.startTime,
            endTime: dragging.endTime,
          });
          setRefreshKey(k => k + 1);
        }
      } finally {
        // SEMPRE limpa o estado de drag ao final, mesmo se houver erro
        setDragging(null);
        setDragOverEmpId(null);
      }
    };

    const onCancel = () => {
      setDragging(null);
      setDragOverEmpId(null);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
    };
  }, [dragging, getEmpAtX, START_HOUR, END_HOUR, SNAP_MINUTES, currentDate]);

  // ── Redimensionamento da duração pela alça inferior ───────────────────────
  useEffect(() => {
    if (!resizing) return;

    const onMove = (e: PointerEvent) => {
      const start = new Date(resizing.appt.startTime);
      const originalEnd = new Date(resizing.originalEndTime);
      const originalDuration = (originalEnd.getTime() - start.getTime()) / 60_000;
      const deltaMinutes = ((e.clientY - resizing.startY) / HOUR_HEIGHT) * 60;
      const snappedDelta = snapToGrid(deltaMinutes, SNAP_MINUTES);
      const startMinutes = start.getHours() * 60 + start.getMinutes();
      const maxDuration = Math.max(SNAP_MINUTES, END_HOUR * 60 - startMinutes);
      const duration = Math.min(maxDuration, Math.max(SNAP_MINUTES, originalDuration + snappedDelta));
      const newEnd = new Date(start.getTime() + duration * 60_000).toISOString();

      if (newEnd === resizing.lastEndTime) return;
      appointmentsStore.updateLocal(resizing.appt.id, { endTime: newEnd });
      setResizing(current => current ? { ...current, lastEndTime: newEnd } : current);
      setRefreshKey(k => k + 1);
    };

    const onUp = async () => {
      const current = resizing;
      setResizing(null);
      if (current.lastEndTime === current.originalEndTime) {
        discardPending();
        return;
      }

      try {
        await appointmentsStore.update(current.appt.id, { endTime: current.lastEndTime });
        commitSnapshot();
        toast.success("Duração do agendamento atualizada!");
      } catch {
        discardPending();
        appointmentsStore.updateLocal(current.appt.id, { endTime: current.originalEndTime });
        setRefreshKey(k => k + 1);
        toast.error("Erro ao ajustar a duração — revertendo");
      }
    };

    const onCancel = () => {
      appointmentsStore.updateLocal(resizing.appt.id, { endTime: resizing.originalEndTime });
      discardPending();
      setResizing(null);
      setRefreshKey(k => k + 1);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
    };
  }, [resizing, END_HOUR, SNAP_MINUTES, commitSnapshot, discardPending]);

  // ── Drag start ────────────────────────────────────────────────────────────
  const handleDragStart = useCallback((appt: Appointment, y: number, x: number) => {
    setDragging(appt);
    setDragPos({ x, y });
    dragStartY.current = y;
    dragStartX.current = x;

    // Calcula o offset interno: quantos pixels abaixo do topo do bloco o usuário tocou
    // Isso serve para que ao soltar, o horário reflita o topo do bloco, não o dedo
    const apptStart = new Date(appt.startTime);
    const empCol = gridRef.current?.querySelector<HTMLElement>(`[data-emp-id="${appt.employeeId}"]`);
    if (empCol) {
      const colRect = empCol.getBoundingClientRect();
      const yInCol = y - colRect.top;
      const apptTopInCol = timeToPixels(apptStart, START_HOUR);
      dragOffsetY.current = yInCol - apptTopInCol;
    } else {
      dragOffsetY.current = 0;
    }
  }, [START_HOUR]);

  // ── Modal helpers ─────────────────────────────────────────────────────────
  const openNew = useCallback((empId: number, hour: number, minute = 0) => {
    capturePending();
    setShowPackages(false);
    setEditingAppt(null);
    setDefaultEmpId(empId);
    setDefaultHour(hour);
    setDefaultMinute(minute);
    setGroupClientName(undefined);
    setGroupId(undefined);
    setModalOpen(true);
  }, [capturePending]);

  const openEdit = useCallback((appt: Appointment) => {
    setShowPackages(false);
    if (isTimeBlock(appt)) {
      capturePending();
      setEditingBlock(appt);
      setBlockModalOpen(true);
      return;
    }
    capturePending();
    setEditingAppt(appt);
    setGroupClientName(undefined);
    setGroupId(undefined);
    setModalOpen(true);
  }, [capturePending]);

  const openNewBlock = useCallback(() => {
    capturePending();
    setEditingBlock(null);
    setBlockModalOpen(true);
  }, [capturePending]);

  // Called from AppointmentModal when user clicks "Adicionar outro serviço"
  const openGroupAdd = useCallback((clientName: string, existingGroupId: string) => {
    setEditingAppt(null);
    setDefaultEmpId(undefined);
    setDefaultHour(9);
    setDefaultMinute(0);
    setGroupClientName(clientName);
    setGroupId(existingGroupId);
    setRefreshKey(k => k + 1);
    setModalOpen(true);
  }, []);

  const navigateDate = (dir: number) =>
    setSelectedDate(format(dir > 0 ? addDays(currentDate, 1) : subDays(currentDate, 1), "yyyy-MM-dd"));

  const completedCount = appointments.filter(a => a.status === "completed").length;
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showPackages, setShowPackages] = useState(false);

  return (
    <div className="flex flex-col h-full" style={{ userSelect: dragging ? "none" : undefined }}>

      {/* ── Header ── */}
      <div className="flex items-center gap-1.5 md:gap-3 px-2 md:px-6 py-2 md:py-3 border-b border-border bg-card/30 backdrop-blur-sm flex-nowrap overflow-x-auto">
        <div className="flex items-center gap-1 md:gap-2 min-w-0 flex-1">
          <Button variant="outline" size="icon" onClick={() => navigateDate(-1)} className="h-8 w-8 bg-transparent">
            <ChevronLeft className="w-3 h-3" />
          </Button>

          {/* Chip de data + ícone calendário com Popover */}
          <Popover open={showDatePicker} onOpenChange={setShowDatePicker}>
            <PopoverTrigger asChild>
              <div className="flex items-center gap-2 min-w-0 px-3 py-1.5 rounded-lg bg-gradient-to-r from-primary/15 to-primary/5 border border-primary/40 cursor-pointer hover:border-primary/70 hover:from-primary/20 hover:to-primary/10 transition-all shadow-sm">
                <span className="text-xs md:text-sm font-bold text-primary capitalize truncate max-w-[112px] md:max-w-none">
                  {formattedDate}
                </span>
                <Calendar className="w-4 h-4 text-primary flex-shrink-0" />
              </div>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0 bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 border border-slate-700 shadow-2xl rounded-xl" align="start">
              <div className="p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold text-slate-400 uppercase tracking-widest">Selecione a Data</p>
                    <p className="text-lg font-bold text-white mt-1">{format(parseISO(selectedDate), "MMMM yyyy", { locale: ptBR })}</p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 px-3 text-xs font-bold uppercase tracking-wider bg-primary/20 hover:bg-primary/30 text-primary border border-primary/40 rounded-md"
                    onClick={() => {
                      setSelectedDate(format(new Date(), "yyyy-MM-dd"));
                      setShowDatePicker(false);
                    }}
                  >
                    Hoje
                  </Button>
                </div>
                <div className="bg-slate-800/50 rounded-lg p-3 border border-slate-700/50">
                  <CalendarUI
                    mode="single"
                    selected={parseISO(selectedDate)}
                    onSelect={(date) => {
                      if (date) {
                        const newDate = format(date, "yyyy-MM-dd");
                        setSelectedDate(newDate);
                        setShowDatePicker(false);
                      }
                    }}
                    locale={ptBR}
                    initialFocus
                    disabled={(date) => false}
                    className="[&_.rdp]:text-white [&_.rdp-caption]:text-white [&_.rdp-head_cell]:text-slate-300 [&_.rdp-cell]:text-white [&_.rdp-day]:text-white [&_.rdp-day_selected]:bg-primary [&_.rdp-day_selected]:text-white [&_.rdp-day_today]:border-primary [&_.rdp-button:hover]:bg-slate-700 [&_.rdp-button]:text-white"
                  />
                </div>
              </div>
            </PopoverContent>
          </Popover>

          <Button variant="outline" size="icon" onClick={() => navigateDate(1)} className="h-8 w-8 bg-transparent">
            <ChevronRight className="w-3 h-3" />
          </Button>
          <Button
            variant="outline" size="sm"
            onClick={() => setSelectedDate(format(new Date(), "yyyy-MM-dd"))}
            className="text-xs h-8 hidden md:inline-flex bg-transparent"
          >
            Hoje
          </Button>
        </div>

        <div className="flex items-center gap-0.5 md:gap-1.5 ml-0 flex-shrink-0">
          {/* Undo / Redo */}
          <Button
            variant="ghost" size="icon"
            onClick={handleUndo}
            disabled={undoLoading || undoStack.current.length === 0}
            className="h-8 w-8"
            title="Desfazer (Ctrl+Z)"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </Button>
          <Button
            variant="ghost" size="icon"
            onClick={handleRedo}
            disabled={undoLoading || redoStack.current.length === 0}
            className="h-8 w-8"
            title="Refazer (Ctrl+Y)"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </Button>
          <Button
            variant="outline" size="sm" onClick={openNewBlock}
            className="gap-1 h-8 text-xs bg-transparent border-amber-500/40 text-amber-300 hover:bg-amber-500/10"
            title="Reservar horário para almoço, médico ou outro motivo"
          >
            <Lock className="w-3 h-3" />
            <span className="hidden md:inline">Bloquear horário</span>
          </Button>
          <Badge variant="secondary" className="text-xs hidden md:inline-flex">
            {completedCount}/{appointments.length}
          </Badge>
        </div>
      </div>

      {/* ── Grid ── */}
      <div className="flex-1 overflow-auto" ref={gridRef}>
        <div className="flex min-w-max">

          {/* Time column — sticky left */}
          <div className="w-10 md:w-14 flex-shrink-0 sticky left-0 bg-background z-20 border-r border-border">
            <div className="h-10 md:h-12 border-b border-border sticky top-0 bg-background z-20" />
            <div style={{ height: `${TOTAL_HOURS * HOUR_HEIGHT}px`, position: "relative" }}>
              {Array.from({ length: TOTAL_HOURS + 1 }, (_, i) => (
                <div key={i} className="absolute w-full flex justify-end pr-1 md:pr-2"
                  style={{ top: `${i * HOUR_HEIGHT - 8}px` }}>
                  <span className="text-xs text-muted-foreground">
                    {String(START_HOUR + i).padStart(2, "0")}:00
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Employee columns */}
          {employees.length === 0 ? (
            <div className="flex-1 flex items-center justify-center p-12 text-muted-foreground">
              <div className="text-center">
                <p className="text-lg font-medium mb-1">Nenhum funcionário cadastrado</p>
                <p className="text-sm">Cadastre funcionários para visualizar a agenda</p>
              </div>
            </div>
          ) : (
            employees.map(emp => (
              <div key={emp.id} className="flex-shrink-0" style={{ width: `${MIN_COL_WIDTH}px` }}>
                {/* Employee header — sticky top */}
                <div className="h-10 md:h-12 border-b border-border flex items-center justify-center gap-1.5 px-2 sticky top-0 bg-card/80 backdrop-blur-sm z-20">
                  {/* Avatar: foto se disponível, senão inicial */}
                  <div
                    style={{
                      width: 26, height: 26,
                      borderRadius: "50%",
                      backgroundColor: emp.color,
                      boxShadow: `0 0 0 2px ${emp.color}44`,
                      flexShrink: 0,
                      overflow: "hidden",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 11,
                      fontWeight: 700,
                      color: "#fff",
                    }}
                  >
                    {emp.photoUrl
                      ? <img src={emp.photoUrl} alt={emp.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      : emp.name.charAt(0).toUpperCase()
                    }
                  </div>
                  <span className="text-xs md:text-sm font-bold text-white uppercase tracking-wide truncate">{emp.name.split(" ")[0]}</span>
                </div>

                {/* Droppable zone wrapper — identified by data-emp-id */}
                <div data-emp-id={emp.id}>
                  <EmployeeColumn
                    employee={emp}
                    appointments={apptsByEmployee[emp.id] ?? []}
                    serviceMap={serviceMap}
                    groupIds={groupIds}
                    isDragOver={dragOverEmpId === emp.id}
                    onColumnClick={openNew}
                    onAppointmentClick={openEdit}
                    onDragStart={handleDragStart}
                    onResizeStart={handleResizeStart}
                    startHour={START_HOUR}
                    cardOpacity={appointmentAppearance.cardOpacity}
                    textContrast={appointmentAppearance.textContrast}
                    totalHours={TOTAL_HOURS}
                    snapMinutes={SNAP_MINUTES}
                  />
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* ── Drag ghost follows pointer ── */}
      {dragging && <DragGhost appt={dragging} x={dragPos.x} y={dragPos.y} />}

      {/* ── Modal ── */}
      <AppointmentModal
        open={modalOpen}
        onClose={() => { discardPending(); setModalOpen(false); setEditingAppt(null); }}
        appointment={editingAppt}
        defaultEmployeeId={defaultEmpId}
        defaultHour={defaultHour}
        defaultMinute={defaultMinute}
        selectedDate={selectedDate}
        groupClientName={groupClientName}
        groupId={groupId}
        showPackages={showPackages}
        onSuccess={() => {
          commitSnapshot();
          setRefreshKey(k => k + 1);
          setModalOpen(false);
          setEditingAppt(null);
        }}
        onAddGroupService={openGroupAdd}
      />
      <TimeBlockModal
        open={blockModalOpen}
        onClose={() => { discardPending(); setBlockModalOpen(false); setEditingBlock(null); }}
        employees={employees}
        selectedDate={selectedDate}
        block={editingBlock}
        onSuccess={() => {
          commitSnapshot();
          setRefreshKey(k => k + 1);
          setBlockModalOpen(false);
          setEditingBlock(null);
        }}
      />
    </div>
  );
}
