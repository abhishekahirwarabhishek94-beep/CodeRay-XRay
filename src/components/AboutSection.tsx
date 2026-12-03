import React from 'react';
import {
  Calendar,
  Code2,
  Cpu,
  ExternalLink,
  Github,
  GraduationCap,
  Info,
  Linkedin,
  Mail,
  ScanLine,
  User,
} from 'lucide-react';

export const DEVELOPER_PROFILE = {
  name: 'Abhishek',
  role: 'Founder & Developer',
  college: 'SATI Vidisha',
  course: 'B.Tech CSE Core',
  email: 'abhishekahirwarabhishek94@gmail.com',
  githubUrl: 'https://github.com/abhishekahirwarabhishek94-beep',
  linkedinUrl: 'https://www.linkedin.com/in/abhishek-ahirwar-ai',
} as const;

export const PROJECT_INFO = {
  productName: 'CodeRay XRay',
  description: 'An interactive code visualization and learning platform for students.',
  creationYear: '2026',
  version: typeof __APP_VERSION__ === 'string' && __APP_VERSION__ ? __APP_VERSION__ : '',
} as const;

export const AboutSection: React.FC = React.memo(() => {
  const versionBadge = PROJECT_INFO.version ? `v${PROJECT_INFO.version}` : '—';

  return (
    <section
      aria-labelledby="about-coderay-heading"
      className="pt-3 border-t border-[#1E293B] space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="about-coderay-heading"
          className="font-mono text-xs font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5"
        >
          <Info className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <span>About CodeRay XRay</span>
        </h2>
        {PROJECT_INFO.version && (
          <span className="px-2 py-0.5 rounded-md font-mono text-[10px] font-semibold bg-cyan-500/10 text-cyan-300 border border-cyan-500/30">
            {versionBadge}
          </span>
        )}
      </div>

      {/* 1. About the Product */}
      <div className="rounded-lg border border-[#1E293B] bg-[#0B0F19] p-3 space-y-2">
        <div className="text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-400">
          About the Product
        </div>
        <div className="flex items-start gap-2.5">
          <div className="relative flex items-center justify-center w-9 h-9 rounded-lg bg-cyan-500/10 border border-cyan-400/40 shrink-0 shadow-[0_0_12px_rgba(56,189,248,0.14)]">
            <Cpu className="w-4 h-4 text-cyan-400" />
            <ScanLine className="w-3 h-3 text-emerald-400 absolute -bottom-1 -right-1 bg-[#0B0F19] rounded-sm p-[1px]" />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold text-slate-100">
                {PROJECT_INFO.productName}
              </span>
              {PROJECT_INFO.version && (
                <span className="px-1.5 py-0.5 rounded font-mono text-[10px] bg-slate-800/90 text-cyan-300 border border-[#1E293B]">
                  {versionBadge}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-300 leading-relaxed">
              {PROJECT_INFO.description}
            </p>
          </div>
        </div>
      </div>

      {/* 2. Meet the Developer (no developer photo or invented portfolio) */}
      <div className="rounded-lg border border-[#1E293B] bg-[#0B0F19] p-3 space-y-2">
        <div className="text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-400">
          Meet the Developer
        </div>
        <div className="flex items-start gap-2.5">
          <div
            aria-hidden="true"
            className="flex items-center justify-center w-9 h-9 rounded-lg bg-emerald-500/10 border border-emerald-500/35 shrink-0 font-mono text-xs font-bold text-emerald-300"
          >
            <Code2 className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-100">
                <User className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                {DEVELOPER_PROFILE.name}
              </span>
              <span className="px-2 py-0.5 rounded-full font-mono text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
                {DEVELOPER_PROFILE.role}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-300">
              <span className="inline-flex items-center gap-1 font-medium text-slate-200">
                <GraduationCap className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                {DEVELOPER_PROFILE.college}
              </span>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-[11px] text-slate-400">
                {DEVELOPER_PROFILE.course}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Connect */}
      <div className="rounded-lg border border-[#1E293B] bg-[#0B0F19] p-3 space-y-2">
        <div className="text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-400">
          Connect
        </div>
        <div className="space-y-1.5">
          <a
            href={`mailto:${DEVELOPER_PROFILE.email}`}
            className="flex items-center justify-between gap-2 rounded-md border border-[#1E293B] bg-[#0F1624] hover:border-cyan-400/50 hover:bg-[#131D31] px-2.5 py-2 text-[11px] text-slate-200 transition-colors group"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Mail className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span className="font-mono truncate">{DEVELOPER_PROFILE.email}</span>
            </span>
            <span className="font-mono text-[10px] text-cyan-300 shrink-0 group-hover:underline">
              Email
            </span>
          </a>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            <a
              href={DEVELOPER_PROFILE.githubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-2 rounded-md border border-[#1E293B] bg-[#0F1624] hover:border-cyan-400/50 hover:bg-[#131D31] px-2.5 py-2 text-[11px] font-medium text-slate-200 transition-colors"
            >
              <span className="inline-flex items-center gap-1.5">
                <Github className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                <span>GitHub</span>
              </span>
              <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
            </a>

            <a
              href={DEVELOPER_PROFILE.linkedinUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-2 rounded-md border border-[#1E293B] bg-[#0F1624] hover:border-cyan-400/50 hover:bg-[#131D31] px-2.5 py-2 text-[11px] font-medium text-slate-200 transition-colors"
            >
              <span className="inline-flex items-center gap-1.5">
                <Linkedin className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span>LinkedIn</span>
              </span>
              <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
            </a>
          </div>
        </div>
      </div>

      {/* 4. Project Information */}
      <div className="rounded-lg border border-[#1E293B] bg-[#0B0F19] p-3 space-y-2">
        <div className="text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-400">
          Project Information
        </div>
        <dl className="grid grid-cols-2 gap-2 text-[11px]">
          <div className="rounded border border-[#1E293B] bg-[#0F1624] px-2.5 py-1.5">
            <dt className="font-mono text-[10px] text-slate-400">Version</dt>
            <dd className="font-mono font-semibold text-cyan-300 mt-0.5">
              {versionBadge}
            </dd>
          </div>
          <div className="rounded border border-[#1E293B] bg-[#0F1624] px-2.5 py-1.5">
            <dt className="font-mono text-[10px] text-slate-400">Created</dt>
            <dd className="font-mono font-semibold text-slate-200 mt-0.5 inline-flex items-center gap-1">
              <Calendar className="w-3 h-3 text-emerald-400 shrink-0" />
              <span>{PROJECT_INFO.creationYear}</span>
            </dd>
          </div>
        </dl>
        <p className="text-[10px] font-mono text-slate-400 text-center pt-0.5">
          © {PROJECT_INFO.creationYear} {DEVELOPER_PROFILE.name}. All rights reserved.
        </p>
      </div>
    </section>
  );
});
