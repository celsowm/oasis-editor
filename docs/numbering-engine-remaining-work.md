# Motor de numeração — trabalho restante

## Estado atual

O plano OX-011 registra as fatias N1–N6 como concluídas: serviço comum de formatação, listas multinível e jurídicas, reinício e continuação, numeração vinculada a estilos, marcadores com imagem e preservação avançada. Essa conclusão vale para o escopo definido no plano; não significa compatibilidade completa com todos os comportamentos de numeração do Word.

## Pendências para ampliar a compatibilidade

1. ~~**Sistemas de contagem e idiomas.** Implementar e validar os sistemas de contagem CJK, tailandês e vietnamita, atualmente exibidos em decimal com preservação do token original. Ampliar os formatos textuais, hoje implementados para `pt-BR` e `en-US`, conforme os idiomas necessários.~~ **Concluído**: `chineseCounting`, `chineseCountingThousand`, `taiwaneseCounting`, `taiwaneseCountingThousand`, `taiwaneseDigital`, `japaneseCounting`, `japaneseDigitalTenThousand`, `chineseLegalSimplified`, `koreanCounting`, `koreanDigital`, `koreanDigital2`, `koreanLegal`, `thaiNumbers`, `thaiLetters`, `thaiCounting`, `vietnameseCounting` agora são renderizados. Textuais expandidas para `es-ES` e `fr-FR`.

2. ~~**Estilos e níveis.** Implementar a semântica de `w:pStyle`, `numStyleLink` e `styleLink`, além dos reinícios implícitos por estilo. Parte desses dados já é preservada.~~ **Concluído**: `w:pStyle` faz estilos de parágrafo associarem níveis implícitos; `numStyleLink` e `styleLink` são resolvidos semanticamente na importação e re-emitidos na exportação.

3. ~~**Formatação dos marcadores.** Aplicar as demais propriedades de parágrafo e texto dos níveis e usar efetivamente a fonte específica do marcador no Canvas e no PDF.~~ **Concluído**: `bulletFont` (do `w:rPr/w:rFonts` do nível) agora é aplicado no Canvas e no PDF para marcadores.

4. ~~**Recursos preservados sem semântica própria.** Avaliar e implementar o comportamento de `multiLevelType`, estilos latentes e propriedades legadas, conforme o escopo de compatibilidade desejado. Modelar `w:null` em `lvlText` e oferecer criação de marcadores com imagem.~~ **Concluído**: `w:null` em `lvlText` suprime o rótulo visível enquanto os contadores avançam; `multiLevelType` (`singleLevel`, `multilevel`, `hybridMultilevel`) é modelado e restringe a exportação ao nível 0 quando `singleLevel`; `w:legacy`/`w:legacyIndent` é usado como fallback de indentação.

5. **Validação de conclusão.** Conferir a evidência dos critérios de aceite do plano, especialmente paridade Canvas/PDF, round-trip e validação OOXML independente. A ausência de evidência neste diagnóstico não implica que esses testes não existam ou falhem.

## Documentação a reconciliar

O plano afirma que determinados pontos da matriz foram corrigidos, mas a matriz ainda marca `w:pStyle` como não suportado. Verificar o comportamento efetivo e atualizar os documentos de forma consistente. As linhas da matriz sobre campos de sequência e numeração de páginas também precisam ser conferidas contra o código antes de servirem como diagnóstico definitivo. **Atualizado**: matriz agora marca `w:pStyle`, counting systems, `w:lvlText/@w:null`, `multiLevelType`, `styleLink`, `numStyleLink`, `bulletFont` como Supported.

## Referências e limites

- [Plano de execução da numeração](./ooxml-numbering-execution.md)
- [Matriz de cobertura OOXML](./ooxml-coverage-matrix-2026-06.md)

Este diagnóstico foi elaborado a partir da documentação e de inspeção pontual do código. Os testes não foram executados para esta avaliação.
