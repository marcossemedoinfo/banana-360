# 🍌 Ache a Banana 360°

Jogo panorâmico 360° construído em **HTML, CSS e JavaScript puro** (zero dependências externas).

🔗 **Jogar online (GitHub Pages):** https://marcossemedoinfo.github.io/banana-360/

## ✨ Recursos

- **Giroscópio com Quatérnios + Permissão iOS 13+**: usa `DeviceOrientationEvent` convertido em quatérnios (`YXZ` + compensação de orientação de tela + suavização SLERP) para visão 360° sem *gimbal lock*, com fluxo de permissão nativo no Safari/iOS.
- **Arrastar Mouse / Toque + Teclado**: controle fluido com inércia suave no mouse/touch e suporte às teclas `WASD` / setas.
- **5 Mundos 360°**:
  1. 🌴 **Selva Tropical** (Fácil)
  2. 🏖️ **Praia Paradisíaca** (Fácil)
  3. 🌃 **Cidade Neon** (Médio)
  4. 🐠 **Fundo do Mar** (Difícil)
  5. 🚀 **Estação Espacial** (Mestre)
- **Radar Quente / Frio**: mede a distância angular 3D real até a banana escondida (`Congelando`, `Frio`, `Morno`, `Quente`, `Pegando Fogo!`) com pulso visual e sonar Web Audio.
- **Lupa Óptica 2×**: lente circular com ampliação vetorial 2× real (atalho `Z` ou `Espaço`) e detecção precisa de clique/toque dentro da lente.
- **Bússola 360°**: fita contínua com pontos cardeais/colaterais (`N, NE, L, SE, S, SO, O, NO`) e leitura em graus (`0°–359°`).
- **Sons Web Audio API**: sintetizador procedural (sonar do radar dinâmico, cliques, lupa, iscas amarelas, dicas e fanfarra de vitória).

## 🚀 Executar localmente

Basta servir a pasta com qualquer servidor HTTP estático:

```bash
python3 -m http.server 8080
```

Abra `http://localhost:8080` no navegador. Para testar o giroscópio em celulares (especialmente iOS), acesse via HTTPS (como o link do GitHub Pages).
