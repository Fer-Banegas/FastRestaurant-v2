import 'package:flutter/material.dart';

class Logotipo extends StatelessWidget {
  const Logotipo({super.key});
  @override
  Widget build(BuildContext context) => FittedBox(
    fit: BoxFit.scaleDown,
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 48,
          height: 52,
          decoration: BoxDecoration(
            color: const Color(0xfff71924),
            borderRadius: BorderRadius.circular(16),
          ),
          child: const Icon(Icons.restaurant, color: Colors.white, size: 30),
        ),
        const SizedBox(width: 12),
        Text.rich(
          TextSpan(
            children: [
              TextSpan(
                text: 'Fast',
                style: TextStyle(
                  color: Theme.of(context).colorScheme.onSurface,
                ),
              ),
              const TextSpan(
                text: 'Restaurant',
                style: TextStyle(color: Color(0xfff07883)),
              ),
            ],
          ),
          style: const TextStyle(
            fontSize: 29,
            fontWeight: FontWeight.w800,
            letterSpacing: -1,
          ),
        ),
      ],
    ),
  );
}
