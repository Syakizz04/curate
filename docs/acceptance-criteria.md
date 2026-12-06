# Curate Acceptance Criteria

## MVP Acceptance Criteria

The initial usable release is complete only when every item below is verified:

1. The extension can be installed in Chrome (Manifest V3).
2. The user can configure filtering without modifying source code.
3. Reddit, YouTube, and Threads adapters are implemented and verified against actual website behaviour.
4. All three platforms use the same shared filtering engine.
5. Rule-based filtering works without an AI model.
6. Matching posts are completely removed from supported feeds.
7. Dynamic feeds are handled without repeated processing.
8. Users can inspect why content was hidden.
9. Users can manually restore hidden content.
10. Feedback events are recorded locally.
11. Repeated feedback can generate keyword, phrase, and source suggestions.
12. Suggestions require explicit user approval.
13. Approved suggestions become active rules.
14. Rejected suggestions remain inactive and are not repeatedly regenerated without new evidence.
15. Rules and preferences persist across browser restarts.
16. The separate web dashboard communicates reliably and securely with the extension.
17. Filtering works offline.
18. No content is sent to an external AI service.
19. Website layout changes or model failures do not crash the extension.
20. Automated tests cover core logic, adapters, and learning functionality.
21. Documentation explains installation, architecture, and development.
22. The shared architecture is suitable for future Android integration.

## Feedback Learning Acceptance Criteria

- Feedback is stored locally.
- Repeated hide, dismiss, and report actions can produce rule suggestions.
- Suggestions include supporting evidence (occurrence count, distinct content count, platforms, and examples).
- Users can edit a suggestion's keyword, phrase, or platform scope before approving.
- Users can approve or reject suggestions.
- Only approved suggestions become active filtering rules.
- Existing active rules are not duplicated.
- Users can reverse an approval.
- Learning never silently modifies active filtering behaviour.
