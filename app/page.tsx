import React from 'react';
import Navbar from '@/components/Navbar';
import Hero from '@/components/Hero';
import AboutSection from '@/components/AboutSection';
import PollSection from '@/components/PollSection';
import EventsSection from '@/components/EventsSection';
import GallerySection from '@/components/GallerySection';
import SupportersSection from '@/components/SupportersSection';
import Footer from '@/components/Footer';
import PwaInstallPrompt from '@/components/PwaInstallPrompt';

export default function HomePage() {
  return (
    <main className="relative min-h-screen w-full max-w-[100vw] overflow-x-hidden flex flex-col bg-transparent">
      {/* Barra de Navegação Superior */}
      <Navbar />

      {/* Banner Cinematográfico (Hero) */}
      <Hero />

      {/* Seção Sobre / Filosofia da Marca (Editável no Admin -> Página Inicial) */}
      <AboutSection />

      {/* Enquete / Votação da Comunidade (exibida somente quando houver enquete ativa) */}
      <PollSection />

      {/* Seção de Eventos Dinâmicos */}
      <EventsSection />

      {/* Seção da Galeria com Lightbox e Comentários */}
      <GallerySection />

      {/* Seção de Apoiadores (LupratuVR & Ph4nt0m) */}
      <SupportersSection />

      {/* Rodapé Oficial */}
      <Footer />

      {/* Sugestão discreta de instalação do PWA na Landing Page */}
      <PwaInstallPrompt
        appKey="main"
        appTitle="Lycoris Garden VR"
        description="Adicione o Lycoris Garden VR à tela inicial para acompanhar eventos, galeria e comunidade com 1 toque."
        iconUrl="/icons/icon-192.png"
        accentColor="#E11D48"
        variant="subtle"
        delayMs={3500}
      />
    </main>
  );
}
