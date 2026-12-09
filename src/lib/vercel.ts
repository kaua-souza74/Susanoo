"use server";

import { cookies } from "next/headers";
import { ADMIN_SESSION_COOKIE, isAuthenticatedAdmin } from "@/lib/admin/auth";

const PROJECT_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const STATIC_FILE = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,150}\.(?:html?|css|m?js|json|txt|xml|svg|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf|mp4|webm|mp3|pdf)$/iu;
const PROJECT_CONFIG_FILES = new Set(["package.json", "vercel.json", "now.json"]);

type DeploymentFile = { file: string; data: string; encoding?: "utf-8" | "base64" };

export async function deployToVercel(projectId: string, files: DeploymentFile[], target: "production" | "preview" = "production") {
    const cookieStore = await cookies();
    const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
    const authorized = await isAuthenticatedAdmin(token);

    if (!authorized) {
        throw new Error("Não autorizado: sessão administrativa inválida ou inexistente.");
    }

    if (typeof projectId !== "string" || !PROJECT_ID.test(projectId)) {
        throw new Error("Identificador de projeto inválido.");
    }
    if (target !== "production" && target !== "preview") {
        throw new Error("Destino de publicação inválido.");
    }
    if (!Array.isArray(files) || !files.length) {
        throw new Error("Inclua arquivos estáticos para publicar.");
    }
    const names = new Set<string>();
    for (const entry of files) {
        if (typeof entry?.file !== "string" || typeof entry.data !== "string"
            || !STATIC_FILE.test(entry.file) || entry.file.includes("..")
            || (entry.encoding !== undefined && entry.encoding !== "utf-8" && entry.encoding !== "base64")) {
            throw new Error("A publicação aceita somente arquivos estáticos com nomes válidos.");
        }
        const name = entry.file.toLowerCase();
        if (PROJECT_CONFIG_FILES.has(name) || names.has(name)) {
            throw new Error("A publicação inclui um arquivo de configuração ou um nome duplicado.");
        }
        names.add(name);
    }

    const VERCEL_TOKEN = process.env.VERCEL_TOKEN;
    if (!VERCEL_TOKEN) {
        throw new Error("Token da Vercel não configurado. Adicione VERCEL_TOKEN ao seu .env.local");
    }

    try {
        const response = await fetch('https://api.vercel.com/v13/deployments', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${VERCEL_TOKEN}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                name: `susanoo-site-${projectId.toLowerCase()}`,
                files: files.map(f => ({
                    file: f.file,
                    data: f.data,
                    encoding: f.encoding ?? 'utf-8'
                })),
                ...(target === "production" ? { target: "production" } : {}),
                projectSettings: {
                    framework: null
                }
            })
        });

        const result = await response.json();

        if (!response.ok) {
            console.error("Vercel recusou a publicação do site.", { status: response.status });
            throw new Error("A Vercel recusou a publicação do site.");
        }

        // 2. Tentar pegar um Alias (link curto) se disponível, senão usa a URL técnica
        if (typeof result.url !== "string" || !result.url) {
            throw new Error("A Vercel não retornou uma URL para o deployment.");
        }
        const finalUrl = target === "preview" ? result.url : (result.alias && result.alias.length > 0)
            ? result.alias[0]
            : result.url;

        return {
            url: `https://${finalUrl}`,
            id: result.id
        };

    } catch (error) {
        console.error("Vercel Deploy Error:", error);
        throw error;
    }
}
