'use client';

import React, { useState, useId } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  getEnergyWindows,
  formatHour,
  Chronotype,
} from '@/lib/energy-math';
import { Sun, Sunset, Moon, Coffee, Sparkles, Clock, Compass, Layers } from 'lucide-react';

export function InteractiveHeroDemo() {
  const [wakeHour, setWakeHour] = useState<number>(6.5); // 06:30 default
  const [chronotype, setChronotype] = useState<Chronotype>('Lark');
  const prefersReducedMotion = useReducedMotion();

  const sliderId = useId();
  const windows = getEnergyWindows(wakeHour, chronotype);

  // Width and height of SVG viewport
  const svgWidth = 800;
  const svgHeight = 220;
  const paddingX = 40;
  const paddingBottom = 40;
  const chartWidth = svgWidth - paddingX * 2;
  const chartHeight = svgHeight - paddingBottom - 20;

  // Map hour (0..24) to X coordinate
  const hourToX = (hour: number) => {
    return paddingX + (hour / 24) * chartWidth;
  };

  // Generate 24h curve coordinates
  const curvePoints: [number, number][] = [];
  const sampleSteps = 96; // every 15 mins

  for (let i = 0; i <= sampleSteps; i++) {
    const h = (i / sampleSteps) * 24;
    // Energy formula based on wake and windows
    let energy = 25; // default sleep baseline

    // Awake range
    const wake = windows.wakeHour;
    const sleep = windows.sleepHour;
    const isAwake = sleep > wake ? (h >= wake && h <= sleep) : (h >= wake || h <= sleep);

    if (isAwake) {
      // Calculate cycle relative to wake
      const hoursSinceWake = (h - wake + 24) % 24;

      if (chronotype === 'Lark') {
        if (hoursSinceWake < 1.0) {
          energy = 30 + hoursSinceWake * 35; // waking up
        } else if (hoursSinceWake <= 4.5) {
          energy = 85 + Math.sin(((hoursSinceWake - 1) / 3.5) * Math.PI) * 12; // Morning Peak
        } else if (hoursSinceWake <= 6.5) {
          energy = 75 - ((hoursSinceWake - 4.5) / 2) * 35; // decline
        } else if (hoursSinceWake <= 9.0) {
          energy = 35 + Math.sin(((hoursSinceWake - 6.5) / 2.5) * Math.PI) * 8; // Slump
        } else if (hoursSinceWake <= 12.0) {
          energy = 55 + Math.sin(((hoursSinceWake - 9.0) / 3) * Math.PI) * 18; // Second wind
        } else {
          energy = Math.max(18, 65 - ((hoursSinceWake - 12.0) / 4) * 45); // Wind down
        }
      } else if (chronotype === 'Balancer') {
        if (hoursSinceWake < 1.5) {
          energy = 30 + hoursSinceWake * 25;
        } else if (hoursSinceWake <= 6.0) {
          energy = 82 + Math.sin(((hoursSinceWake - 1.5) / 4.5) * Math.PI) * 14; // Mid-day peak
        } else if (hoursSinceWake <= 7.0) {
          energy = 70 - ((hoursSinceWake - 6.0)) * 25;
        } else if (hoursSinceWake <= 9.5) {
          energy = 40 + Math.sin(((hoursSinceWake - 7.0) / 2.5) * Math.PI) * 7; // Slump
        } else if (hoursSinceWake <= 12.5) {
          energy = 60 + Math.sin(((hoursSinceWake - 9.5) / 3) * Math.PI) * 14; // Second wind
        } else {
          energy = Math.max(18, 60 - ((hoursSinceWake - 12.5) / 3.5) * 40);
        }
      } else {
        // Night Owl
        if (hoursSinceWake < 2.5) {
          energy = 30 + hoursSinceWake * 15; // Slow wake
        } else if (hoursSinceWake <= 4.5) {
          energy = 55 + Math.sin(((hoursSinceWake - 2.5) / 2) * Math.PI) * 10;
        } else if (hoursSinceWake <= 6.5) {
          energy = 42 + Math.sin(((hoursSinceWake - 4.5) / 2) * Math.PI) * 6; // Early afternoon dip
        } else if (hoursSinceWake <= 10.5) {
          energy = 88 + Math.sin(((hoursSinceWake - 6.5) / 4) * Math.PI) * 10; // Late Peak
        } else if (hoursSinceWake <= 13.0) {
          energy = 70 + Math.sin(((hoursSinceWake - 10.5) / 2.5) * Math.PI) * 12; // Evening focus
        } else {
          energy = Math.max(20, 68 - ((hoursSinceWake - 13.0) / 3) * 45);
        }
      }
    } else {
      energy = 18; // sleep baseline
    }

    const x = hourToX(h);
    const y = svgHeight - paddingBottom - (energy / 100) * chartHeight;
    curvePoints.push([x, y]);
  }

  // Create SVG path string
  const pathD = curvePoints.reduce((acc, [x, y], idx) => {
    if (idx === 0) return `M ${x} ${y}`;
    const [prevX, prevY] = curvePoints[idx - 1];
    const cpX = (prevX + x) / 2;
    return `${acc} C ${cpX} ${prevY}, ${cpX} ${y}, ${x} ${y}`;
  }, '');

  // Fill path closing to bottom baseline
  const baselineY = svgHeight - paddingBottom;
  const fillD = `${pathD} L ${paddingX + chartWidth} ${baselineY} L ${paddingX} ${baselineY} Z`;

  // Compute current hour marker (local client time)
  const currentHourDecimal = typeof window !== 'undefined'
    ? new Date().getHours() + new Date().getMinutes() / 60
    : 14.5;

  return (
    <div className="w-full max-w-5xl mx-auto rounded-3xl border dark:border-moonlight-border dark:bg-moonlight-surface bg-daylight-surface border-daylight-border shadow-2xl p-4 sm:p-7 md:p-9 transition-colors">
      {/* Top Banner: Estimated Rhythm & Honest Positioning */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-6 border-b dark:border-neutral-800/80 border-neutral-200">
        <div className="flex items-center gap-2.5">
          <span className="flex h-2.5 w-2.5 rounded-full bg-cadence-deep animate-ping" />
          <span className="text-xs uppercase tracking-widest font-bold text-cadence-deep">
            Interactive Simulator
          </span>
          <span className="text-neutral-400 dark:text-neutral-600">•</span>
          <span className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">
            Estimated rhythm (non-medical mathematical model)
          </span>
        </div>

        {/* Caffeine Cutoff pill */}
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-500/10 border border-amber-500/20 text-xs font-medium text-amber-700 dark:text-cadence-learning">
          <Coffee className="w-3.5 h-3.5 text-amber-500 shrink-0" aria-hidden="true" />
          <span>Cutoff rule of thumb:</span>
          <span className="font-doto font-bold">{formatHour(windows.caffeineCutoff)}</span>
          <span className="text-[11px] opacity-75 hidden sm:inline">(8.5h before sleep)</span>
        </div>
      </div>

      {/* Controls: Wake Time Slider + Chronotype Switch */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 my-6 items-center">
        {/* Wake Time Slider */}
        <div className="md:col-span-6 space-y-2.5 bg-neutral-50 dark:bg-moonlight-surfaceMuted/40 p-4 rounded-2xl border dark:border-neutral-800 border-neutral-200/80">
          <div className="flex justify-between items-center">
            <label htmlFor={sliderId} className="text-xs font-semibold uppercase tracking-wider text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
              <Sun className="w-4 h-4 text-amber-500" />
              <span>Target Wake Time</span>
            </label>
            <span className="font-doto font-extrabold text-lg text-emerald-600 dark:text-cadence-deep bg-emerald-500/10 px-2.5 py-0.5 rounded-md border border-emerald-500/20">
              {formatHour(wakeHour)}
            </span>
          </div>
          <input
            id={sliderId}
            type="range"
            min="5.0"
            max="10.5"
            step="0.25"
            value={wakeHour}
            onChange={(e) => setWakeHour(parseFloat(e.target.value))}
            aria-valuemin={5.0}
            aria-valuemax={10.5}
            aria-valuenow={wakeHour}
            aria-valuetext={formatHour(wakeHour)}
            className="w-full h-2 bg-neutral-200 dark:bg-neutral-700 rounded-lg appearance-none cursor-pointer accent-cadence-deep focus:outline-none"
          />
          <div className="flex justify-between text-[11px] text-neutral-500 dark:text-neutral-400 font-mono">
            <span>05:00 Early</span>
            <span>07:30 Typical</span>
            <span>10:30 Late</span>
          </div>
        </div>

        {/* Chronotype Selector */}
        <div className="md:col-span-6 space-y-2 bg-neutral-50 dark:bg-moonlight-surfaceMuted/40 p-4 rounded-2xl border dark:border-neutral-800 border-neutral-200/80">
          <span className="text-xs font-semibold uppercase tracking-wider text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
            <Compass className="w-4 h-4 text-cadence-deep" />
            <span>Biological Chronotype</span>
          </span>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Chronotype selector">
            {(
              [
                { id: 'Lark', label: 'Morning Lark', icon: Sun },
                { id: 'Balancer', label: 'Steady Balancer', icon: Sunset },
                { id: 'NightOwl', label: 'Night Owl', icon: Moon },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const isSelected = chronotype === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => setChronotype(item.id)}
                  className={`flex flex-col items-center justify-center py-2.5 px-2 rounded-xl text-xs font-semibold transition-all border ${
                    isSelected
                      ? 'bg-cadence-deep text-neutral-950 border-cadence-deep shadow-sm'
                      : 'bg-white dark:bg-neutral-800/60 text-neutral-700 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700 hover:border-cadence-deep/50'
                  }`}
                >
                  <Icon className={`w-4 h-4 mb-1 ${isSelected ? 'text-neutral-950' : 'text-neutral-500 dark:text-neutral-400'}`} />
                  <span className="text-center truncate w-full">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* SVG 24-Hour Energy Curve Chart */}
      <div className="relative w-full rounded-2xl overflow-hidden bg-white dark:bg-[#0c0f0b] border dark:border-neutral-800 border-neutral-200 pt-6 pb-2 px-2">
        {/* Shaded Area Labels */}
        <div className="absolute top-3 left-6 flex items-center gap-4 text-xs font-medium">
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-md bg-cadence-deep/40 border border-cadence-deep inline-block" />
            <span className="text-neutral-700 dark:text-neutral-300 font-semibold">
              Peak Focus ({formatHour(windows.peakStart)} – {formatHour(windows.peakEnd)})
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-md bg-cadence-admin/40 border border-cadence-admin inline-block" />
            <span className="text-neutral-700 dark:text-neutral-300 font-semibold">
              Natural Dip ({formatHour(windows.slumpStart)} – {formatHour(windows.slumpEnd)})
            </span>
          </div>
        </div>

        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full h-auto overflow-visible select-none"
          role="img"
          aria-label={`24-hour biological energy curve for ${chronotype} waking at ${formatHour(wakeHour)}. Peak from ${formatHour(windows.peakStart)} to ${formatHour(windows.peakEnd)}.`}
        >
          <defs>
            <linearGradient id="curveGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38E1B0" stopOpacity="0.45" />
              <stop offset="60%" stopColor="#38E1B0" stopOpacity="0.10" />
              <stop offset="100%" stopColor="#38E1B0" stopOpacity="0.0" />
            </linearGradient>

            {/* Shaded zone patterns */}
            <linearGradient id="peakHighlight" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38E1B0" stopOpacity="0.25" />
              <stop offset="100%" stopColor="#38E1B0" stopOpacity="0.02" />
            </linearGradient>

            <linearGradient id="slumpHighlight" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#C9BCEB" stopOpacity="0.25" />
              <stop offset="100%" stopColor="#C9BCEB" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Grid lines & Hour markers */}
          {[0, 4, 8, 12, 16, 20, 24].map((hour) => {
            const x = hourToX(hour);
            return (
              <g key={hour}>
                <line
                  x1={x}
                  y1={25}
                  x2={x}
                  y2={baselineY}
                  stroke="currentColor"
                  strokeOpacity="0.08"
                  strokeDasharray="4 4"
                />
                <text
                  x={x}
                  y={baselineY + 22}
                  textAnchor="middle"
                  className="text-[11px] fill-neutral-400 dark:fill-neutral-500 font-doto font-medium"
                >
                  {String(hour % 24).padStart(2, '0')}:00
                </text>
              </g>
            );
          })}

          {/* Shaded Peak Region */}
          <rect
            x={hourToX(windows.peakStart)}
            y={25}
            width={Math.max(10, hourToX(windows.peakEnd) - hourToX(windows.peakStart))}
            height={baselineY - 25}
            fill="url(#peakHighlight)"
            rx="8"
          />

          {/* Shaded Slump Region */}
          <rect
            x={hourToX(windows.slumpStart)}
            y={25}
            width={Math.max(10, hourToX(windows.slumpEnd) - hourToX(windows.slumpStart))}
            height={baselineY - 25}
            fill="url(#slumpHighlight)"
            rx="8"
          />

          {/* Energy Curve Area Fill */}
          <path d={fillD} fill="url(#curveGradient)" />

          {/* Energy Curve Line */}
          <path
            d={pathD}
            fill="none"
            stroke="#38E1B0"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* "Now" Marker */}
          {currentHourDecimal >= 0 && currentHourDecimal <= 24 && (
            <g>
              <line
                x1={hourToX(currentHourDecimal)}
                y1={20}
                x2={hourToX(currentHourDecimal)}
                y2={baselineY}
                stroke="#F87171"
                strokeWidth="2"
                strokeDasharray="3 3"
              />
              <circle
                cx={hourToX(currentHourDecimal)}
                cy={baselineY}
                r="4.5"
                fill="#F87171"
              />
              <text
                x={hourToX(currentHourDecimal)}
                y={15}
                textAnchor="middle"
                className="text-[10px] fill-red-500 font-bold uppercase tracking-wider"
              >
                Now
              </text>
            </g>
          )}
        </svg>
      </div>

      {/* Dynamic Animated Task Placement Chips */}
      <div className="mt-7 pt-6 border-t dark:border-neutral-800 border-neutral-200">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-cadence-deep" />
            <h4 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
              Live Automated Task Allocation
            </h4>
          </div>
          <span className="text-xs text-neutral-500 dark:text-neutral-400">
            Tasks slide dynamically into matched energy slots
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {/* Deep Work Task */}
          <motion.div
            layout={!prefersReducedMotion}
            transition={{ type: 'spring', damping: 20, stiffness: 180 }}
            className="p-3.5 rounded-2xl border bg-emerald-500/10 border-cadence-deep/30 flex flex-col justify-between"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-cadence-deep">
                Deep Work
              </span>
              <span className="font-doto text-xs font-bold text-neutral-900 dark:text-neutral-100">
                {formatHour(windows.tasks.deepWork)}
              </span>
            </div>
            <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 mt-1">
              Architecture & Strategy
            </p>
            <span className="text-xs text-neutral-600 dark:text-neutral-400 mt-2 flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-cadence-deep" />
              Scheduled in Peak Window
            </span>
          </motion.div>

          {/* Admin Task */}
          <motion.div
            layout={!prefersReducedMotion}
            transition={{ type: 'spring', damping: 20, stiffness: 180 }}
            className="p-3.5 rounded-2xl border bg-purple-500/10 border-cadence-admin/30 flex flex-col justify-between"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-purple-600 dark:text-cadence-admin">
                Low Effort / Admin
              </span>
              <span className="font-doto text-xs font-bold text-neutral-900 dark:text-neutral-100">
                {formatHour(windows.tasks.admin)}
              </span>
            </div>
            <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 mt-1">
              Receipts & Email Backlog
            </p>
            <span className="text-xs text-neutral-600 dark:text-neutral-400 mt-2 flex items-center gap-1">
              <Clock className="w-3 h-3 text-cadence-admin" />
              Scheduled in Afternoon Dip
            </span>
          </motion.div>

          {/* Meeting Task */}
          <motion.div
            layout={!prefersReducedMotion}
            transition={{ type: 'spring', damping: 20, stiffness: 180 }}
            className="p-3.5 rounded-2xl border bg-amber-500/10 border-cadence-creative/30 flex flex-col justify-between"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-cadence-creative">
                Collaborative
              </span>
              <span className="font-doto text-xs font-bold text-neutral-900 dark:text-neutral-100">
                {formatHour(windows.tasks.meeting)}
              </span>
            </div>
            <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 mt-1">
              Team Roadmap Sync
            </p>
            <span className="text-xs text-neutral-600 dark:text-neutral-400 mt-2 flex items-center gap-1">
              <Sunset className="w-3 h-3 text-cadence-creative" />
              Scheduled in Second Wind
            </span>
          </motion.div>
        </div>
      </div>
    </div>
  );
}

