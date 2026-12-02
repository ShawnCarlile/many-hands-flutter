// Ask the community's data a question in plain words, by typing or by voice.
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../services/ai_search.dart';
import '../services/auth_service.dart';
import '../services/data_service.dart';
import '../theme.dart';
import '../widgets/cards.dart';
import '../widgets/ui.dart';
import '../widgets/voice.dart';

const _examples = [
  'What tasks still need someone?',
  "What's overdue?",
  'Anything about food this week?',
  'What am I working on?',
  'Who has the most tasks?',
  'Snow or winter jobs',
];

class AiSearchScreen extends StatefulWidget {
  const AiSearchScreen({super.key});
  @override
  State<AiSearchScreen> createState() => _AiSearchScreenState();
}

class _AiSearchScreenState extends State<AiSearchScreen> {
  final question = TextEditingController();
  bool busy = false;
  String error = '';
  AiSearchResult? result;

  @override
  void dispose() {
    question.dispose();
    super.dispose();
  }

  Future<void> ask([String? text]) async {
    final q = (text ?? question.text).trim();
    if (q.isEmpty || busy) return;
    if (text != null) question.text = text;
    FocusScope.of(context).unfocus();
    final auth = context.read<AuthService>();
    final data = context.read<DataService>();
    setState(() {
      busy = true;
      error = '';
      result = null;
    });
    try {
      final r = await aiSearch(q, data, auth.uid, auth.member?.name ?? 'me');
      if (mounted) setState(() => result = r);
    } on AiSearchException catch (e) {
      if (mounted) setState(() => error = e.message);
    } catch (e) {
      if (mounted) setState(() => error = 'AI search had a problem. Please try again.');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final uid = context.read<AuthService>().uid;
    final r = result;
    return Scaffold(
      appBar: AppBar(title: const Text('AI search')),
      body: ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 32), children: [
        const Muted('Ask about issues, tasks or members in your own words. Tap the mic to speak.'),
        const SizedBox(height: 12),
        TextField(
          controller: question,
          textInputAction: TextInputAction.search,
          textCapitalization: TextCapitalization.sentences,
          onSubmitted: (_) => ask(),
          decoration: InputDecoration(
            hintText: 'e.g. What still needs a volunteer?',
            prefixIcon: const Icon(Icons.auto_awesome),
            suffixIcon: VoiceInputButton(controller: question, onDone: (t) => ask(t)),
          ),
        ),
        const SizedBox(height: 10),
        FilledButton.icon(
          onPressed: busy ? null : () => ask(),
          icon: busy ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.search),
          label: Text(busy ? 'Thinking…' : 'Ask'),
        ),
        const SizedBox(height: 12),
        if (r == null && !busy)
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final e in _examples) ActionChip(label: Text(e), onPressed: () => ask(e)),
          ]),
        ErrorNote(error),
        if (r != null) ...[
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(color: c.accentSoft, borderRadius: BorderRadius.circular(16)),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Icon(Icons.auto_awesome, color: c.accent, size: 20),
              const SizedBox(width: 10),
              Expanded(child: Text(r.answer.isEmpty ? 'Here is what I found.' : r.answer)),
            ]),
          ),
          if (r.members.isNotEmpty) ...[
            const SizedBox(height: 16),
            Text('Members', style: Theme.of(context).textTheme.titleMedium),
            for (final m in r.members)
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: Avatar(id: m.id, name: m.name, size: 40),
                title: Text(m.name),
                subtitle: Text(workloadLabel(context.read<DataService>().activeTaskCount(m.id))),
                onTap: () => context.push(m.id == uid ? '/me' : '/member/${m.id}'),
              ),
          ],
          if (r.issues.isNotEmpty) ...[
            const SizedBox(height: 16),
            Text('Issues', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 8),
            ...spaced([for (final i in r.issues) IssueCard(issue: i)]),
          ],
          if (r.tasks.isNotEmpty) ...[
            const SizedBox(height: 16),
            Text('Tasks', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 8),
            ...spaced([for (final t in r.tasks) t.assigneeId == null ? OpenTaskCard(task: t, issueTitle: context.read<DataService>().issueById(t.issueId)?.title) : MyTaskCard(task: t)]),
          ],
          const SizedBox(height: 12),
          const Muted('AI answers can be wrong. Open an item to see its real details.', small: true),
        ],
      ]),
    );
  }
}
