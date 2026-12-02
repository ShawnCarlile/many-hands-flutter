// Voice-to-text: a microphone button that types what you say into a text field.
// Uses the phone's built-in speech recognition (Google on Android, Apple on iOS). Free, no key.
import 'package:flutter/material.dart';
import 'package:speech_to_text/speech_to_text.dart';

import '../theme.dart';

final SpeechToText _speech = SpeechToText();
bool? _available;

class VoiceInputButton extends StatefulWidget {
  /// [append] adds the words after existing text (descriptions, comments);
  /// otherwise they replace it (search boxes).
  const VoiceInputButton({super.key, required this.controller, this.append = false, this.onDone});
  final TextEditingController controller;
  final bool append;

  /// Called with the final text when the person stops talking.
  final ValueChanged<String>? onDone;

  @override
  State<VoiceInputButton> createState() => _VoiceInputButtonState();
}

class _VoiceInputButtonState extends State<VoiceInputButton> {
  bool listening = false;
  String before = '';

  Future<void> toggle() async {
    if (listening) {
      await _speech.stop();
      return;
    }
    _available ??= await _speech.initialize(
      onStatus: (status) {
        if ((status == 'done' || status == 'notListening') && mounted && listening) {
          setState(() => listening = false);
          widget.onDone?.call(widget.controller.text);
        }
      },
      onError: (_) {
        if (mounted) setState(() => listening = false);
      },
    );
    if (!mounted) return;
    if (_available != true) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
        content: Text("Voice input isn't available. Allow microphone access for Many Hands in your phone's settings."),
      ));
      return;
    }
    before = widget.controller.text.trimRight();
    setState(() => listening = true);
    await _speech.listen(
      listenOptions: SpeechListenOptions(partialResults: true, cancelOnError: true, listenMode: ListenMode.dictation),
      onResult: (result) {
        final words = result.recognizedWords;
        final text = widget.append && before.isNotEmpty ? '$before $words' : words;
        widget.controller.value = TextEditingValue(text: text, selection: TextSelection.collapsed(offset: text.length));
      },
    );
  }

  @override
  void dispose() {
    if (listening) _speech.stop();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return IconButton(
      tooltip: listening ? 'Stop listening' : 'Speak instead of typing',
      onPressed: toggle,
      icon: Icon(listening ? Icons.mic : Icons.mic_none, color: listening ? c.danger : null),
    );
  }
}
