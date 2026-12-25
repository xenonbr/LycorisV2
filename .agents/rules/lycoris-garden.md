# Regras Permanentes — Lycoris Garden VR

Ao trabalhar neste repositório (`lycoris-garden-web` / `xenonbr/LycorisV2`), siga sempre estas regras:

1. **Idioma e Estilo:** Responda ao usuário de forma concisa em **português (PT-BR)**.
2. **Estética *Red Spider Lily*:** Preserve o tema dark gótico (`#09090D`, `#E11D48` / `lycoris-*`, `#DAAF37` / `gothic-gold`, glassmorphism).
3. **Overlays OBS (`/overlay/*`):** Mantenha todas as rotas `/overlay/*` 100% transparentes, sem Navbar, Footer, Splash Screen ou pétalas de fundo.
4. **Isolamento Multi-Tenant Estrito:** Toda consulta, mutation, webhook, canal Supabase Realtime e overlay deve ser estritamente isolado por `owner_id` / `created_by_id`. Nunca misture dados entre contas diferentes.
5. **Compressão Obrigatória:** Todo upload de imagem no admin deve usar `compressImageFile` (WebP) e todo upload de áudio deve usar `compressAudioFile` (limite 3 MB).
6. **Módulos do Painel Admin:** Qualquer novo módulo adicionado (`AdminModuleKey`) deve aparecer automaticamente em `components/admin/DashboardTab.tsx` quando o usuário tiver permissão (e ficar oculto caso contrário).
7. **Sem APIs Externas Desnecessárias:** Prefira soluções 100% nativas com Next.js + Supabase + Vercel.
8. **Loja de Pontos Privada por Link:** Nunca adicione links para `/loja-pontos/[key]` na Navbar ou na Home; cada conta compartilha seu link exclusivo pelo painel.
9. **Coluna de Nick no Sistema de Pontos:** Na tabela `supporter_points`, a coluna normalizada chama-se `nick_normalized`.
10. **Contexto Completo:** Leia `HANDOFF.md` na raiz do repositório sempre que iniciar uma nova sessão neste projeto.
11. **Zero Emojis na Construção do Site (Ícones Góticos Personalizados):** Nunca utilize emojis Unicode em componentes, botões, badges, títulos, notificações, pop-ups ou textos exibidos na interface do site. Para ícones utilitários simples, use os vetores do projeto (`lucide-react` ou SVGs/componentes existentes em `components/GrimoireIcons.tsx`). Sempre que uma nova funcionalidade, relíquia, categoria ou destaque visual precisar de um ícone ilustrativo/temático novo, **peça ao usuário a geração/envio do ícone personalizado** antes de implementar, mantendo o padrão gótico *Red Spider Lily* (e otimizando/compactando os arquivos recebidos em WebP para economizar storage). Para a remoção futura dos emojis legados já existentes, consulte `planodeomigis.md` na raiz do repositório.
