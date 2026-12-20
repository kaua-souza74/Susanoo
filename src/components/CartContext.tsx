"use client";
import React, { createContext, useContext, useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";

export type CartItem = {
  id: string;
  name: string;
  price: number | null;
  cover_url?: string;
  source: "project" | "marketplace_template";
};

type CartContextType = {
  items: CartItem[];
  addToCart: (item: CartItem) => Promise<void>;
  removeFromCart: (item: Pick<CartItem, "id" | "source">) => Promise<void>;
  clearCart: () => Promise<void>;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  cartError: string | null;
};

const CartContext = createContext<CartContextType | undefined>(undefined);
const LOCAL_CART_KEY = "susanoo_cart";

function readLocalTemplateItems(): CartItem[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(LOCAL_CART_KEY) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is CartItem =>
      item && typeof item === "object" && item.source === "marketplace_template" &&
      typeof item.id === "string" && typeof item.name === "string" && Number.isFinite(item.price)
    );
  } catch {
    return [];
  }
}

function saveLocalTemplateItems(items: CartItem[]) {
  try {
    localStorage.setItem(LOCAL_CART_KEY, JSON.stringify(items.filter((item) => item.source === "marketplace_template")));
  } catch {
    // The in-memory cart remains usable for this tab when browser storage is unavailable.
  }
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [cartError, setCartError] = useState<string | null>(null);

  useEffect(() => {
    void supabase.auth.getSession().then(({ data: { session }, error }) => {
      if (error) setCartError("Não foi possível verificar a sessão do carrinho.");
      setUserId(session?.user?.id || null);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user?.id || null);
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    let active = true;
    const loadCart = async () => {
      setIsLoaded(false);
      setCartError(null);
      const localTemplateItems = readLocalTemplateItems();
      if (!userId) {
        if (active) {
          setItems(localTemplateItems);
          setIsLoaded(true);
        }
        return;
      }

      try {
        const { data: cartRows, error: cartLoadError } = await supabase
          .from("cart_items")
          .select("project_id")
          .eq("user_id", userId);
        if (cartLoadError) throw new Error("Não foi possível carregar os itens persistidos do carrinho.");

        const projectIds = [...new Set((cartRows ?? []).map((row: { project_id: string | null }) => row.project_id).filter((id): id is string => Boolean(id)))];
        let projectItems: CartItem[] = [];
        if (projectIds.length) {
          const { data: projects, error: projectsError } = await supabase
            .from("projects")
            .select("id,name,cover_url")
            .in("id", projectIds);
          if (projectsError) throw new Error("Não foi possível resolver os projetos salvos no carrinho.");
          if ((projects ?? []).length !== projectIds.length) throw new Error("Alguns projetos salvos no carrinho não estão visíveis para esta conta.");
          projectItems = (projects ?? []).map((project: { id: string; name: string; cover_url: string | null }) => ({
            id: project.id,
            name: project.name,
            price: null,
            cover_url: project.cover_url ?? undefined,
            source: "project",
          }));
        }

        if (active) setItems([...projectItems, ...localTemplateItems]);
      } catch (error) {
        if (active) {
          setItems(localTemplateItems);
          setCartError(error instanceof Error ? error.message : "Erro ao carregar o carrinho.");
        }
      } finally {
        if (active) setIsLoaded(true);
      }
    };
    void loadCart();
    return () => { active = false; };
  }, [userId]);

  useEffect(() => {
    if (isLoaded) saveLocalTemplateItems(items);
  }, [items, isLoaded]);

  // O carrinho de templates fica neste navegador, então pode guardar algo que a conta já comprou
  // (compra confirmada com a aba fechada ou feita em outro aparelho). Confere ao carregar e ao abrir.
  const templateIds = items.filter((item) => item.source === "marketplace_template").map((item) => item.id).join(",");
  useEffect(() => {
    if (!isLoaded || !userId || !templateIds) return;
    let active = true;
    void supabase
      .from("marketplace_purchases")
      .select("template_id")
      .eq("buyer_id", userId)
      .eq("status", "completed")
      .in("template_id", templateIds.split(","))
      .then(({ data }) => {
        // Se a consulta falhar, o servidor ainda recusa cobrar de novo.
        const owned = new Set((data ?? []).map((row: { template_id: string }) => row.template_id));
        if (active && owned.size) setItems((current) => current.filter((item) => item.source !== "marketplace_template" || !owned.has(item.id)));
      });
    return () => { active = false; };
  }, [isLoaded, userId, templateIds, isCartOpen]);

  const addToCart = async (item: CartItem) => {
    setCartError(null);
    const exists = items.some((current) => current.id === item.id && current.source === item.source);
    if (exists) {
      setIsCartOpen(true);
      return;
    }
    if (item.source === "project" && userId) {
      const { error } = await supabase.from("cart_items").insert([{ user_id: userId, project_id: item.id }]);
      if (error) {
        setCartError("Não foi possível salvar este projeto no carrinho.");
        setIsCartOpen(true);
        return;
      }
    }
    setItems((current) => [...current, item]);
    setIsCartOpen(true);
  };

  const removeFromCart = async (target: Pick<CartItem, "id" | "source">) => {
    setCartError(null);
    if (target.source === "project" && userId) {
      const { error } = await supabase.from("cart_items").delete().eq("user_id", userId).eq("project_id", target.id);
      if (error) {
        setCartError("Não foi possível remover o projeto salvo do carrinho.");
        return;
      }
    }
    setItems((current) => current.filter((item) => item.id !== target.id || item.source !== target.source));
  };

  const clearCart = async () => {
    setCartError(null);
    if (userId) {
      const { error } = await supabase.from("cart_items").delete().eq("user_id", userId);
      if (error) {
        setCartError("Não foi possível limpar os itens persistidos do carrinho.");
        return;
      }
    }
    setItems([]);
    try { localStorage.removeItem(LOCAL_CART_KEY); } catch { /* Keep the in-memory result. */ }
  };

  return (
    <CartContext.Provider value={{ items, addToCart, removeFromCart, clearCart, isCartOpen, setIsCartOpen, cartError }}>
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used within a CartProvider");
  return context;
}
