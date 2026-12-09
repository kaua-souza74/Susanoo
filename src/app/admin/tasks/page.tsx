/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/set-state-in-effect, react-hooks/immutability */
"use client";
import { useState, useEffect , useRef } from "react";
import { Plus, MoreHorizontal, LayoutList, ChevronDown, Check, X, Trash2, Search } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { PageSkeleton } from "@/components/ui/skeleton";

const TEAM = [
    { name: 'Davi', color: 'bg-emerald-600', ring: 'ring-emerald-600/30' },
    { name: 'Vinícius', color: 'bg-blue-600', ring: 'ring-blue-600/30' },
    { name: 'Lucas', color: 'bg-orange-600', ring: 'ring-orange-600/30' },
    { name: 'Kauã', color: 'bg-accent', ring: 'ring-accent/30' }
];

export default function AdminTrello() {
   const [tasks, setTasks] = useState<any[]>([]);
   const [projects, setProjects] = useState<any[]>([]);
   const [team, setTeam] = useState<any[]>(TEAM);
   const [loadError, setLoadError] = useState<string | null>(null);
   const [initialLoading, setInitialLoading] = useState(true);

   // Trello Menu Customizado
   const [filterProject, setFilterProject] = useState<string>("all");
   const [isDropdown, setIsDropdown] = useState(false);
   const [searchQuery, setSearchQuery] = useState("");

   // Criação de Modal Options
   const [isModalOpen, setIsModalOpen] = useState(false);
   const [newTask, setNewTask] = useState({ title: '', assignee: TEAM[0].name, project_id: 'all' });

   const getProjectDisplayName = (proj: any) => {
      if (!proj) return "Geral";
      const email = proj.profiles?.email || "Sem Cliente";
      return `${email} - ${proj.name}`;
   };

   const internalIds = useRef<Set<string>>(new Set());
   const load = async () => {
      setLoadError(null);
      try {
         const resProjects = await fetch('/api/admin/projects');
         if (!resProjects.ok) throw new Error("Não foi possível carregar projetos.");
         const jsonProjs = await resProjects.json();
         const resStaff = await fetch('/api/admin/team');
         const staff = resStaff.ok ? ((await resStaff.json()).team || []) : [];
         const adminIds = new Set(staff.filter((m: any) => m.role === 'admin' || m.role === 'Administrador').map((m: any) => m.id));
         // Tarefas internas: projetos sem dev (a equipe Susanoo atende) ou com um admin como dev.
         // Projetos de desenvolvedores parceiros ficam com eles e não entram neste quadro.
         const internal = (jsonProjs.projects || []).filter((p: any) => !p.developer_id || adminIds.has(p.developer_id));
         setProjects(internal);
         internalIds.current = new Set(internal.map((p: any) => p.id));
      } catch (err) {
         setLoadError(err instanceof Error ? err.message : "Não foi possível carregar projetos.");
      }

      try {
         const response = await fetch('/api/admin/work-items?kind=tasks');
         const result = await response.json();
         if (!response.ok) throw new Error(result.error || "Não foi possível carregar tarefas.");
         setTasks((result.items || []).filter((t: any) => !t.project_id || internalIds.current.has(t.project_id)));
      } catch (err) {
         setTasks([]);
         setLoadError(err instanceof Error ? err.message : "Não foi possível carregar tarefas.");
      }

      // Carrega membros reais de equipe cadastrados no banco via endpoint administrativo
      try {
         const resTeam = await fetch('/api/admin/team');
         if (resTeam.ok) {
            const jsonTeam = await resTeam.json();
            const validTeam = (jsonTeam.team || []).filter((m: any) => m.role === 'admin' || m.role === 'Administrador');
            if (validTeam.length > 0) {
               const colors = ['bg-emerald-600', 'bg-blue-600', 'bg-accent', 'bg-orange-600', 'bg-rose-600', 'bg-cyan-600'];
               const loadedTeam = validTeam.map((p: any, idx: number) => ({
                  name: p.name || p.email?.split('@')[0] || `Membro ${idx + 1}`,
                  color: colors[idx % colors.length],
                  ring: `ring-${colors[idx % colors.length].replace('bg-', '')}/30`
               }));
               setTeam(loadedTeam);
            }
         }
      } catch (err) {
         console.error("Erro ao carregar equipe:", err);
      }
      setInitialLoading(false);
   };

   useEffect(() => {
       load();
       const onVisible = () => { if (document.visibilityState === "visible") load(); };
       document.addEventListener("visibilitychange", onVisible);
       return () => document.removeEventListener("visibilitychange", onVisible);
   }, []);

   const cols = [
       { id: 'todo', name: 'A fazer' },
       { id: 'doing', name: 'Em produção' },
       { id: 'review', name: 'Em revisão' },
       { id: 'done', name: 'Entregue' },
   ];

   const handleDragStart = (e: React.DragEvent, taskId: string) => { e.dataTransfer.setData('taskId', taskId); };
   const handleDragOver = (e: React.DragEvent) => { e.preventDefault(); };

   const handleDrop = async (e: React.DragEvent, newStatus: string) => {
       e.preventDefault();
       const taskId = e.dataTransfer.getData('taskId');
       if (!taskId) return;

       try {
          const response = await fetch('/api/admin/work-items', {
             method: 'PATCH',
             headers: { 'Content-Type': 'application/json' },
             body: JSON.stringify({ kind: 'tasks', id: taskId, changes: { status: newStatus } }),
          });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error || "Não foi possível atualizar a tarefa.");
          setTasks(prev => prev.map(t => t.id === taskId ? { ...t, ...result.item } : t));
       } catch (err) {
          alert(err instanceof Error ? err.message : "Não foi possível atualizar a tarefa.");
          await load();
       }
   };

   const handleCreateTaskForm = async (e: React.FormEvent) => {
       e.preventDefault();
       const payload = {
           title: newTask.title,
           status: 'todo',
           assignee: newTask.assignee,
           project_id: newTask.project_id === 'all' ? null : newTask.project_id
       };

       try {
          const response = await fetch('/api/admin/work-items', {
             method: 'POST',
             headers: { 'Content-Type': 'application/json' },
             body: JSON.stringify({ kind: 'tasks', ...payload }),
          });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error || "Falha do servidor.");
          setIsModalOpen(false);
          setNewTask({ title: '', assignee: TEAM[0].name, project_id: 'all' });
          await load();
       } catch (err) {
          alert("Erro ao lançar carta: " + (err instanceof Error ? err.message : "falha do servidor"));
       }
   };

   const handleDeleteTask = async (id: string) => {
       if (confirm("Deseja mobilizar esta carta para o arquivo morto (Deletar)?")) {
           try {
              const response = await fetch(`/api/admin/work-items?kind=tasks&id=${encodeURIComponent(id)}`, { method: 'DELETE' });
              const result = await response.json();
              if (!response.ok) throw new Error(result.error || "Não foi possível remover a tarefa.");
              setTasks(prev => prev.filter(t => t.id !== id));
           } catch (err) {
              alert(err instanceof Error ? err.message : "Não foi possível remover a tarefa.");
           }
       }
   };

   const displayTasks = filterProject === 'all' ? tasks : tasks.filter(t => t.project_id === filterProject);

   const selectedProjectName = filterProject === 'all'
      ? 'Todos os projetos da equipe'
      : projects.find(p => p.id === filterProject)
         ? getProjectDisplayName(projects.find(p => p.id === filterProject))
         : 'Todos';

   if (initialLoading) return <PageSkeleton variant="admin-tasks" />;

   return (
       <div className="relative flex h-full flex-1 flex-col overflow-x-hidden bg-background p-4 sm:p-8 md:p-12 2xl:p-16">

           <div className="flex flex-col md:flex-row justify-between md:items-end gap-6 mb-10 shrink-0">
               <div>
                   <h1 className="text-3xl font-semibold tracking-[-0.03em] mb-1 flex items-center gap-4">
                       Tarefas
                   </h1>
                   <p className="text-foreground/60 text-sm">Projetos atendidos pela equipe Susanoo. Os de desenvolvedores parceiros ficam no painel de cada dev.</p>
               </div>
               <div className="flex flex-col sm:flex-row gap-4 items-center">

                   <div className="relative w-full sm:w-auto z-40">
                       <button onClick={() => setIsDropdown(!isDropdown)} className="bg-surface border border-surface-border hover:border-accent text-foreground h-10 px-4 rounded-lg text-[13px] font-medium flex items-center justify-between w-full sm:w-[320px] transition-all ">
                           <span className="truncate text-left pr-2">{selectedProjectName}</span>
                           <ChevronDown className={`w-4 h-4 text-foreground/50 shrink-0 transition-transform ${isDropdown ? 'rotate-180' : ''}`}/>
                       </button>

                       <AnimatePresence>
                       {isDropdown && (
                           <motion.div
                              initial={{opacity:0, y:-10, scale: 0.98}}
                              animate={{opacity:1, y:0, scale: 1}}
                              exit={{opacity:0, y:-10, scale: 0.98}}
                              className="absolute right-0 top-[110%] z-50 flex w-full min-w-0 flex-col gap-1 overflow-hidden rounded-xl border border-surface-border bg-surface p-2  sm:min-w-[320px]"
                           >
                               <div className="p-2 border-b border-surface-border mb-1 flex items-center gap-2">
                                   <Search className="w-4 h-4 text-foreground/50 shrink-0" />
                                   <input
                                       type="text"
                                       placeholder="Buscar e-mail ou site..."
                                       value={searchQuery}
                                       onChange={(e) => setSearchQuery(e.target.value)}
                                       className="w-full bg-surface border border-surface-border px-4 py-2 rounded-xl text-xs font-medium text-foreground placeholder-foreground/30 focus:border-accent outline-none transition-colors"
                                   />
                               </div>
                               <div className="max-h-[280px] overflow-y-auto custom-scrollbar flex flex-col gap-1 pr-1">
                                   <button
                                       onClick={() => {setFilterProject('all'); setIsDropdown(false); setSearchQuery("");}}
                                       className={`p-3.5 text-xs font-semibold rounded-xl text-left transition-colors flex items-center justify-between ${filterProject === 'all' ? 'bg-accent/20 text-foreground' : 'text-foreground/65 hover:text-foreground hover:bg-surface'}`}
                                   >
                                       Todos os projetos da equipe
                                       {filterProject === 'all' && <Check className="w-4 h-4 text-accent"/>}
                                   </button>
                                   {projects
                                       .filter(p => {
                                           const nameMatch = (p.name || "").toLowerCase().includes(searchQuery.toLowerCase());
                                           const emailMatch = (p.profiles?.email || "").toLowerCase().includes(searchQuery.toLowerCase());
                                           return nameMatch || emailMatch;
                                       })
                                       .map(p => (
                                           <button
                                               key={p.id}
                                               onClick={() => {setFilterProject(p.id); setIsDropdown(false); setSearchQuery("");}}
                                               className={`p-3.5 text-xs font-medium rounded-xl text-left transition-colors flex flex-col border-t border-surface-border ${filterProject === p.id ? 'bg-accent/20 text-foreground' : 'text-foreground/65 hover:text-foreground hover:bg-surface'}`}
                                           >
                                               <span className="text-xs font-semibold text-accent/80 block">{p.profiles?.email || 'Sem Cliente'}</span>
                                               <span className="text-sm font-medium text-foreground mt-0.5">{p.name}</span>
                                           </button>
                                       ))
                                   }
                               </div>
                           </motion.div>
                       )}
                       </AnimatePresence>
                   </div>

                   <button onClick={() => setIsModalOpen(true)} className="bg-accent text-white font-medium text-[13px] h-10 px-4 rounded-lg flex items-center justify-center gap-2 hover:opacity-90 transition-all  w-full sm:w-auto">
                       <Plus className="w-4 h-4"/> Nova tarefa
                   </button>
               </div>
           </div>

           {loadError && <p role="alert" className="mb-6 rounded-xl border border-red-500/30 bg-red-500/5 p-4 text-sm text-red-400">{loadError}</p>}

           <div className="flex flex-1 gap-4 overflow-x-auto w-full pb-8">
               {cols.map(col => {
                   const colTasks = displayTasks.filter(t => t.status === col.id);
                   return (
                       <div key={col.id} onDrop={(e) => handleDrop(e, col.id)} onDragOver={handleDragOver} className="w-[400px] shrink-0 bg-[#0a0a0b]/50 backdrop-blur-xl border border-surface-border rounded-[40px] flex flex-col max-h-[75vh] shadow-3xl">
                           <div className="px-8 py-6 border-b border-surface-border flex justify-between items-center bg-[#0a0a0b] rounded-t-[40px]">
                               <h3 className="font-semibold text-[12px] text-foreground/60 flex items-center gap-3">
                                  {col.name} <span className="bg-surface border border-surface-border text-accent px-3 py-1 rounded-full text-xs">{colTasks.length}</span>
                               </h3>
                               <button className="text-foreground/55 hover:text-foreground transition-colors"><MoreHorizontal className="w-5 h-5"/></button>
                           </div>

                           <div className="flex-1 p-6 overflow-y-auto flex flex-col gap-6 custom-scrollbar">
                               {colTasks.map(task => {
                                   const assigneeMode = team.find(t => t.name === task.assignee) || team[0];
                                   return (
                                   <div
                                      key={task.id}
                                      draggable
                                      onDragStart={(e) => handleDragStart(e, task.id)}
                                      className="bg-[#0f0f10] border border-[#1a1a1a] p-6 rounded-xl hover:border-accent/40 cursor-grab transition-all shadow-xl active:cursor-grabbing group relative"
                                   >
                                       <button
                                          onClick={() => handleDeleteTask(task.id)}
                                          className="absolute top-4 right-4 p-2 bg-red-500/10 text-red-500 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-500 hover:text-foreground"
                                       >
                                          <Trash2 className="w-3.5 h-3.5" />
                                       </button>

                                       <div className="mb-4 flex flex-col gap-0.5">
                                           <span className="text-xs font-medium text-accent">
                                               {task.projects?.profiles?.email || 'Geral'}
                                           </span>
                                           <span className="bg-surface border border-surface-border text-xs font-semibold text-foreground/50 px-3 py-1.5 rounded-lg w-fit">
                                               {task.projects?.name || 'Geral HQ'}
                                           </span>
                                       </div>
                                       <p className="font-medium text-foreground text-lg leading-tight mb-8">
                                           {task.title}
                                       </p>
                                       <div className="flex justify-between items-center pt-5 border-t border-surface-border">
                                           <div className="flex items-center gap-3 bg-black/40 px-3 py-2 rounded-2xl border border-surface-border">
                                               <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold text-foreground ${assigneeMode.color} shadow-lg`}>
                                                   {assigneeMode.name.substring(0,1)}
                                               </div>
                                               <span className="text-[12px] font-medium text-foreground/55 tracking-tight">{assigneeMode.name}</span>
                                           </div>
                                           <span className="text-xs font-semibold text-foreground/55">
                                               {new Date(task.created_at).toLocaleDateString('pt-BR', {day:'2-digit', month: 'short'})}
                                           </span>
                                       </div>
                                   </div>
                               )})}

                               <button onClick={() => setIsModalOpen(true)} className="w-full py-6 mt-2 rounded-xl border-2 border-dashed border-surface-border text-foreground/55 font-semibold text-[11px] hover:border-accent/20 hover:text-accent/60 transition-all flex justify-center items-center gap-3">
                                   <Plus className="w-4 h-4"/> Adicionar tarefa
                               </button>
                           </div>
                       </div>
                   );
               })}
           </div>

           {/* Modal Task */}
           <AnimatePresence>
           {isModalOpen && (
               <div className="fixed inset-0 bg-black/90 backdrop-blur-md z-[100] flex items-center justify-center p-6">
                   <motion.div initial={{opacity:0, scale:0.95}} animate={{opacity:1, scale:1}} exit={{opacity:0, scale:0.95}} className="w-full max-w-xl bg-[#0a0a0a] border border-surface-border p-10 rounded-[40px] shadow-3xl relative">
                       <button onClick={() => setIsModalOpen(false)} className="absolute top-8 right-8 text-foreground/50 hover:text-foreground"><X className="w-6 h-6"/></button>
                       <h3 className="text-3xl font-semibold text-foreground mb-8">Mobilizar Operação</h3>

                       <form onSubmit={handleCreateTaskForm} className="flex flex-col gap-6">
                           <div>
                               <label className="block text-xs font-semibold text-foreground/50 mb-3">Qual a Missão?</label>
                               <input type="text" autoFocus required value={newTask.title} onChange={e => setNewTask({...newTask, title: e.target.value})} placeholder="Ex: Deploy Home Client X" className="w-full bg-surface border border-surface-border p-3 text-foreground rounded-2xl outline-none focus:border-accent" />
                           </div>

                           <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                               <div>
                                   <label className="block text-xs font-semibold text-foreground/50 mb-3">Projeto Associado</label>
                                   <select value={newTask.project_id} onChange={e => setNewTask({...newTask, project_id: e.target.value})} className="w-full bg-surface border border-surface-border p-3 text-foreground rounded-2xl outline-none focus:border-accent appearance-none cursor-pointer">
                                       <option value="all">Geral HQ (Sem Projeto)</option>
                                       {projects.map(p => <option key={p.id} value={p.id}>{getProjectDisplayName(p)}</option>)}
                                   </select>
                               </div>
                               <div>
                                   <label className="block text-xs font-semibold text-foreground/50 mb-3">Executivo Agente</label>
                                   <select value={newTask.assignee} onChange={e => setNewTask({...newTask, assignee: e.target.value})} className="w-full bg-surface border border-surface-border p-3 text-foreground rounded-2xl outline-none focus:border-accent appearance-none cursor-pointer">
                                       {team.map(m => <option key={m.name} value={m.name}>{m.name}</option>)}
                                   </select>
                               </div>
                           </div>

                           <div className="flex gap-4 mt-8">
                               <button type="button" onClick={() => setIsModalOpen(false)} className="px-8 py-5 rounded-2xl font-semibold text-[12px] text-foreground/50 hover:bg-surface hover:text-foreground flex-1 transition-all">Abortar</button>
                               <button type="submit" className="px-8 py-5 rounded-2xl font-semibold text-[12px] bg-white text-black hover:opacity-90 shadow-3xl flex-1 transition-all">Lançar Carta</button>
                           </div>
                       </form>
                   </motion.div>
               </div>
           )}
           </AnimatePresence>

       </div>
   );
}
