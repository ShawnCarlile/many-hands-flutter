// AI search: ask a question in plain words ("what's overdue on the food drive?") and Gemini
// picks the matching issues, tasks and members from the community's data.
// Runs through Firebase AI Logic, so no API key lives in the app. Free on the Gemini Developer API tier.
import 'dart:convert';

import 'package:firebase_ai/firebase_ai.dart';

import '../config.dart';
import '../logic/dates.dart';
import '../logic/health.dart';
import '../models.dart';
import 'data_service.dart';

class AiSearchResult {
  AiSearchResult({required this.answer, required this.issues, required this.tasks, required this.members});
  final String answer;
  final List<Issue> issues;
  final List<Task> tasks;
  final List<Member> members;
}

class AiSearchException implements Exception {
  const AiSearchException(this.message);
  final String message;
  @override
  String toString() => message;
}

String _clean(String s) => s.replaceAll(RegExp(r'[\n|]'), ' ').trim();

/// Turns the community's data into compact lines the model can read.
String _describe(DataService data, String uid) {
  final b = StringBuffer();
  final memberIndex = <String, String>{};
  b.writeln('MEMBERS (id | name | email | active tasks)');
  for (var i = 0; i < data.members.length; i++) {
    final m = data.members[i];
    memberIndex[m.id] = 'm$i';
    b.writeln('m$i | ${_clean(m.name)}${m.id == uid ? ' (me)' : ''} | ${m.email} | ${data.activeTaskCount(m.id)}');
  }
  String who(String? id) => id == null ? 'nobody' : _clean(data.nameOf(id));

  b.writeln('\nISSUES (id | title | status | due | owner | health | description)');
  for (final i in data.issues) {
    final h = issueHealth(data.tasksFor(i.id));
    b.writeln('${i.id} | ${_clean(i.title)} | ${i.status}${isOverdue(i) ? ' OVERDUE' : ''} | ${i.dueDate ?? 'none'} | '
        '${who(i.ownerId)} | ${h.label} (${h.unassigned} unclaimed of ${h.total}) | ${_clean(i.description)}');
  }
  b.writeln('\nTASKS (id | title | status | due | assigned to | issue)');
  for (final t in data.tasks) {
    final issue = data.issueById(t.issueId);
    if (issue == null) continue;
    b.writeln('${t.id} | ${_clean(t.title)} | ${t.status}${isOverdue(t) ? ' OVERDUE' : ''} | ${t.dueDate ?? 'none'} | '
        '${who(t.assigneeId)} | ${_clean(issue.title)}');
  }
  return b.toString();
}

Future<AiSearchResult> aiSearch(String question, DataService data, String uid, String myName) async {
  final model = FirebaseAI.googleAI().generativeModel(
    model: aiSearchModel,
    generationConfig: GenerationConfig(responseMimeType: 'application/json', temperature: 0.1),
    systemInstruction: Content.system(
      'You are the search assistant inside "Many Hands", a volunteer coordination app for $communityName. '
      'Today is ${todayISO()}. The person asking is $myName. '
      'Answer only from the data provided. Find the issues, tasks and members that match the question, '
      'understanding synonyms and intent (for example "food" matches pantry and meal work, '
      '"unclaimed" or "needs help" means assigned to nobody, "my" means assigned to or owned by $myName). '
      'Reply with JSON only, shaped exactly like '
      '{"answer": "one or two friendly sentences", "issueIds": [], "taskIds": [], "memberIds": []}. '
      'Use only ids that appear in the data. Return at most 30 ids in total, most relevant first. '
      'If nothing matches, say so in answer and return empty lists.',
    ),
  );

  final GenerateContentResponse response;
  try {
    response = await model.generateContent([
      Content.text('DATA\n${_describe(data, uid)}\nQUESTION\n$question'),
    ]);
  } catch (e) {
    final text = e.toString();
    if (text.contains('PERMISSION_DENIED') || text.contains('has not been used') || text.contains('API_KEY') || text.contains('403')) {
      throw const AiSearchException(
          'AI search isn\'t turned on yet. In the Firebase console, open AI Logic and click Get started (free Gemini Developer API).');
    }
    if (text.contains('Network') || text.contains('SocketException') || text.contains('Failed host lookup')) {
      throw const AiSearchException("Can't reach the AI right now. Check your connection and try again.");
    }
    throw AiSearchException('AI search had a problem: ${text.length > 160 ? '${text.substring(0, 160)}…' : text}');
  }

  final raw = (response.text ?? '').trim();
  Map<String, dynamic> json;
  try {
    final start = raw.indexOf('{'), end = raw.lastIndexOf('}');
    json = jsonDecode(start >= 0 && end > start ? raw.substring(start, end + 1) : raw) as Map<String, dynamic>;
  } catch (_) {
    return AiSearchResult(answer: raw.isEmpty ? 'No answer came back. Try asking another way.' : raw, issues: [], tasks: [], members: []);
  }

  List<String> ids(String key) => (json[key] is List ? json[key] as List : const []).whereType<String>().toList();
  final membersByShortId = {for (var i = 0; i < data.members.length; i++) 'm$i': data.members[i]};
  return AiSearchResult(
    answer: (json['answer'] as String?)?.trim() ?? '',
    issues: [for (final id in ids('issueIds')) ?data.issueById(id)],
    tasks: [for (final id in ids('taskIds')) ?data.taskById(id)],
    members: [for (final id in ids('memberIds')) ?membersByShortId[id]],
  );
}
