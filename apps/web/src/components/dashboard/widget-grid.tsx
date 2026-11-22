'use client';

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  WIDGET_WIDTHS,
  type DashboardDto,
  type DashboardOptions,
  type Widget,
  type WidgetType,
} from '@tradejournal/shared';
import { ArrowLeft, ArrowRight, GripVertical, Maximize2, Minimize2, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import type { FormatContext } from '@/lib/dashboard-format';
import { cn } from '@/lib/utils';
import { CalendarWidget } from './calendar';
import {
  CumulativePnlWidget,
  DailyPnlWidget,
  DistributionWidget,
  DrawdownWidget,
  EquityCurveWidget,
} from './charts';
import { EdgeScoreWidget, ProgressWidget, TradesWidget, WinLossWidget } from './widgets';

export const WIDGET_LABELS: Record<WidgetType, string> = {
  calendar: 'P&L calendar',
  'calendar-advanced': 'P&L calendar (advanced)',
  'equity-curve': 'Equity curve',
  'cumulative-pnl': 'Cumulative P&L',
  'daily-pnl': 'Daily P&L',
  distribution: 'Distribution',
  drawdown: 'Drawdown',
  'win-loss': 'Win vs loss',
  'edge-score': 'Edge Score',
  progress: 'Progress tracker',
  trades: 'Recent trades',
};

// Static class names so Tailwind can see them. Phones: full width; tablets: half/full.
const SPAN: Record<Widget['w'], string> = {
  4: 'md:col-span-6 xl:col-span-4',
  6: 'md:col-span-6',
  8: 'md:col-span-12 xl:col-span-8',
  12: 'md:col-span-12',
};

export interface WidgetContext {
  d: DashboardDto;
  ctx: FormatContext;
  options: DashboardOptions | undefined;
  today: string;
}

function renderWidget(type: WidgetType, w: WidgetContext): ReactNode {
  switch (type) {
    case 'calendar':
      return <CalendarWidget d={w.d} ctx={w.ctx} advanced={false} />;
    case 'calendar-advanced':
      return <CalendarWidget d={w.d} ctx={w.ctx} advanced />;
    case 'equity-curve':
      return <EquityCurveWidget d={w.d} ctx={w.ctx} />;
    case 'cumulative-pnl':
      return <CumulativePnlWidget d={w.d} ctx={w.ctx} />;
    case 'daily-pnl':
      return <DailyPnlWidget d={w.d} ctx={w.ctx} />;
    case 'distribution':
      return <DistributionWidget d={w.d} ctx={w.ctx} />;
    case 'drawdown':
      return <DrawdownWidget d={w.d} ctx={w.ctx} />;
    case 'win-loss':
      return <WinLossWidget d={w.d} ctx={w.ctx} />;
    case 'edge-score':
      return <EdgeScoreWidget d={w.d} />;
    case 'progress':
      return <ProgressWidget d={w.d} today={w.today} />;
    case 'trades':
      return <TradesWidget d={w.d} ctx={w.ctx} options={w.options} />;
  }
}

function SortableWidget({
  widget,
  index,
  count,
  editing,
  onChange,
  onRemove,
  onMove,
  children,
}: {
  widget: Widget;
  index: number;
  count: number;
  editing: boolean;
  onChange: (w: Widget) => void;
  onRemove: () => void;
  onMove: (delta: number) => void;
  children: ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: widget.id, disabled: !editing });
  const label = WIDGET_LABELS[widget.type];
  const nextWidth = WIDGET_WIDTHS[(WIDGET_WIDTHS.indexOf(widget.w) + 1) % WIDGET_WIDTHS.length]!;

  return (
    <div
      ref={setNodeRef}
      data-testid={`widget-${widget.type}`}
      data-widget-id={widget.id}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        'relative col-span-12 min-w-0',
        SPAN[widget.w],
        widget.h === 2 && 'row-span-2',
        isDragging && 'z-20 opacity-80',
        editing && 'rounded-2xl ring-1 ring-accent/40 ring-offset-2 ring-offset-background',
      )}
    >
      {children}
      {editing && (
        <div className="animate-fade absolute inset-x-2 top-2 z-10 flex items-center gap-1 rounded-xl border border-border bg-surface/95 p-1 shadow-lg backdrop-blur">
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            aria-label={`Drag ${label}`}
            className="cursor-grab touch-none rounded-lg p-1.5 text-muted hover:bg-surface-raised hover:text-foreground active:cursor-grabbing"
          >
            <GripVertical className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="min-w-0 flex-1 truncate text-xs font-medium">{label}</span>
          <ToolButton
            label={`Move ${label} earlier`}
            disabled={index === 0}
            onClick={() => onMove(-1)}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </ToolButton>
          <ToolButton
            label={`Move ${label} later`}
            disabled={index === count - 1}
            onClick={() => onMove(1)}
          >
            <ArrowRight className="h-3.5 w-3.5" />
          </ToolButton>
          <ToolButton
            label={`Width ${widget.w} of 12, change to ${nextWidth}`}
            onClick={() => onChange({ ...widget, w: nextWidth })}
          >
            <span className="tabular px-0.5 text-[11px] font-semibold">{widget.w}/12</span>
          </ToolButton>
          <ToolButton
            label={widget.h === 1 ? `Make ${label} taller` : `Make ${label} shorter`}
            onClick={() => onChange({ ...widget, h: widget.h === 1 ? 2 : 1 })}
          >
            {widget.h === 1 ? (
              <Maximize2 className="h-3.5 w-3.5" />
            ) : (
              <Minimize2 className="h-3.5 w-3.5" />
            )}
          </ToolButton>
          <ToolButton label={`Remove ${label}`} onClick={onRemove} danger>
            <Trash2 className="h-3.5 w-3.5" />
          </ToolButton>
        </div>
      )}
    </div>
  );
}

function ToolButton({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'rounded-lg p-1.5 text-muted outline-none hover:bg-surface-raised hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-30',
        danger && 'hover:text-loss',
      )}
    >
      {children}
    </button>
  );
}

/**
 * The widget grid: 12 columns, fixed row height. In edit mode widgets can be dragged
 * (pointer or keyboard: focus the grip, Space, arrows, Space), moved with buttons,
 * resized and removed; changes go to `onLayoutChange` and are saved by the page.
 */
export function WidgetGrid({
  widgets,
  editing,
  onWidgetsChange,
  context,
}: {
  widgets: Widget[];
  editing: boolean;
  onWidgetsChange: (next: Widget[]) => void;
  context: WidgetContext;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = widgets.findIndex((w) => w.id === active.id);
    const to = widgets.findIndex((w) => w.id === over.id);
    onWidgetsChange(arrayMove(widgets, from, to));
  };

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={widgets.map((w) => w.id)} strategy={rectSortingStrategy}>
        <div
          className="stagger grid auto-rows-[320px] grid-cols-12 gap-4"
          data-testid="widget-grid"
        >
          {widgets.map((w, i) => (
            <SortableWidget
              key={w.id}
              widget={w}
              index={i}
              count={widgets.length}
              editing={editing}
              onChange={(next) => onWidgetsChange(widgets.map((x) => (x.id === w.id ? next : x)))}
              onRemove={() => onWidgetsChange(widgets.filter((x) => x.id !== w.id))}
              onMove={(delta) => onWidgetsChange(arrayMove(widgets, i, i + delta))}
            >
              {renderWidget(w.type, context)}
            </SortableWidget>
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
}
