function toPythonSafeJson(value) {
  return JSON.stringify(value || {}, null, 2)
    .replace(/\\/g, "\\\\")
    .replace(/'''/g, "\\'\\'\\'");
}

function generateVisualizationScript(animation = {}, narrationSteps = []) {
  const animationJson = toPythonSafeJson(animation);
  const narrationJson = toPythonSafeJson(narrationSteps);

  return `
from manim import *
import json

ANIMATION = json.loads(r'''${animationJson}''')
NARRATION_STEPS = json.loads(r'''${narrationJson}''')

class AlgorithmScene(Scene):
    def safe_text(self, value, max_len=42):
        text = str(value)
        text = text.replace("\\n", " ")
        return text if len(text) <= max_len else text[:max_len - 3] + "..."

    def format_details(self, details, max_items=5):
        if not isinstance(details, dict):
            return self.safe_text(details, 60)
        parts = []
        for key, value in list(details.items())[:max_items]:
            parts.append(f"{key}: {self.safe_text(value, 18)}")
        return " | ".join(parts) if parts else "No extra details"

    def prettify_type(self, raw_type):
        if not raw_type:
            return "Algorithm Visualization"
        return str(raw_type).replace("_", " ").title() + " Visualization"

    def choose_primary_sequence(self, example_input):
        if isinstance(example_input, list):
            return ("input", example_input)

        if isinstance(example_input, str):
            return ("string", example_input)

        if isinstance(example_input, dict):
            preferred = [
                "nums", "arr", "array", "values", "input", "sequence",
                "chars", "string", "s", "items", "data", "dp"
            ]
            for key in preferred:
                if key in example_input and isinstance(example_input[key], (list, str)):
                    return (key, example_input[key])

            for key, value in example_input.items():
                if isinstance(value, (list, str)):
                    return (key, value)

        return (None, None)

    def build_sequence_visual(self, sequence, label_text):
        if isinstance(sequence, str):
            items = list(sequence)
        elif isinstance(sequence, list):
            items = sequence
        else:
            return None, []

        items = items[:12]
        cells = VGroup()
        index_labels = VGroup()

        for idx, item in enumerate(items):
            cell = RoundedRectangle(width=0.9, height=0.9, corner_radius=0.12)
            cell.set_stroke(WHITE, width=2)
            cell.set_fill(BLACK, opacity=0)

            value = Text(self.safe_text(item, 6), font_size=24)
            value.move_to(cell.get_center())

            index = Text(str(idx), font_size=16, color=GREY_B)
            index.next_to(cell, DOWN, buff=0.08)

            group = VGroup(cell, value)
            cells.add(group)
            index_labels.add(index)

        cells.arrange(RIGHT, buff=0.15)
        index_labels.arrange(RIGHT, buff=0.55)
        index_labels.next_to(cells, DOWN, buff=0.12)

        label = Text(label_text, font_size=24, color=BLUE_B)
        label.next_to(cells, UP, buff=0.2)

        block = VGroup(label, cells, index_labels)
        return block, cells

    def pointer_candidates(self, details):
        if not isinstance(details, dict):
            return []

        candidates = []
        known_keys = [
            "i", "j", "left", "right", "mid", "index", "idx", "pointer",
            "slow", "fast", "l", "r", "currentIndex", "windowStart", "windowEnd"
        ]

        for key, value in details.items():
            if isinstance(value, int) and (key in known_keys or "index" in str(key).lower()):
                candidates.append((str(key), value))

        return candidates[:4]

    def pointer_color(self, key):
        key = str(key)
        if key in ["left", "l", "i", "windowStart"]:
            return YELLOW
        if key in ["right", "r", "j", "windowEnd"]:
            return BLUE
        if key in ["mid"]:
            return GREEN
        return ORANGE

    def construct(self):
        animation = ANIMATION or {}
        example_input = animation.get("exampleInput", {})
        execution_steps = animation.get("executionSteps", []) or []
        animation_type = animation.get("type", "generic")

        if not execution_steps:
            execution_steps = [{
                "step": 1,
                "action": "Explain the solution",
                "details": {"status": "No trace returned by model"}
            }]

        title = Text(self.prettify_type(animation_type), font_size=34, weight=BOLD)
        title.to_edge(UP)
        self.play(FadeIn(title, shift=DOWN), run_time=1.0)

        left_panel = RoundedRectangle(width=6.2, height=5.4, corner_radius=0.16)
        left_panel.set_fill(BLUE_E, opacity=0.08)
        left_panel.set_stroke(BLUE_C, width=2)
        left_panel.to_corner(UL).shift(DOWN * 0.7 + RIGHT * 0.4)

        right_panel = RoundedRectangle(width=6.6, height=5.4, corner_radius=0.16)
        right_panel.set_fill(GREY_E, opacity=0.08)
        right_panel.set_stroke(GREY_C, width=2)
        right_panel.to_corner(UR).shift(DOWN * 0.7 + LEFT * 0.35)

        input_title = Text("Example Input", font_size=24, color=BLUE_B)
        input_title.next_to(left_panel.get_top(), DOWN, buff=0.18)

        step_title = Text("Execution Trace", font_size=24, color=GREEN_B)
        step_title.next_to(right_panel.get_top(), DOWN, buff=0.18)

        self.play(
            Create(left_panel),
            Create(right_panel),
            FadeIn(input_title),
            FadeIn(step_title),
            run_time=1.0
        )

        input_lines = []
        if isinstance(example_input, dict):
            for key, value in list(example_input.items())[:6]:
                input_lines.append(f"{key}: {self.safe_text(value, 28)}")
        elif example_input not in (None, ""):
            input_lines.append(self.safe_text(example_input, 36))
        else:
            input_lines.append("Input not provided")

        input_text = VGroup(*[
            Text(line, font_size=20).scale(0.85) for line in input_lines
        ])
        input_text.arrange(DOWN, aligned_edge=LEFT, buff=0.18)
        input_text.next_to(input_title, DOWN, buff=0.24)
        input_text.align_to(left_panel, LEFT).shift(RIGHT * 0.22)

        self.play(
            LaggedStart(*[FadeIn(line, shift=RIGHT * 0.2) for line in input_text], lag_ratio=0.12),
            run_time=1.0
        )

        sequence_label, primary_sequence = self.choose_primary_sequence(example_input)
        sequence_block = None
        sequence_cells = []
        if primary_sequence is not None:
            sequence_block, sequence_cells = self.build_sequence_visual(primary_sequence, f"Visual: {sequence_label}")
            if sequence_block is not None:
                sequence_block.scale(0.8)
                sequence_block.next_to(input_text, DOWN, buff=0.35)
                sequence_block.align_to(left_panel, LEFT).shift(RIGHT * 0.22)
                if sequence_block.get_bottom()[1] < left_panel.get_bottom()[1] + 0.2:
                    sequence_block.scale(0.82)
                self.play(FadeIn(sequence_block, shift=UP * 0.2), run_time=1.0)

        step_box = RoundedRectangle(width=5.8, height=2.05, corner_radius=0.14)
        step_box.set_fill(GREEN_E, opacity=0.10)
        step_box.set_stroke(GREEN_C, width=2)
        step_box.next_to(step_title, DOWN, buff=0.35)

        step_header = Text("Step 1", font_size=24, color=YELLOW_B)
        step_action = Text("Starting visualization", font_size=24)
        step_details = Text("", font_size=18, color=GREY_A)

        step_group = VGroup(step_header, step_action, step_details)
        step_group.arrange(DOWN, aligned_edge=LEFT, buff=0.16)
        step_group.move_to(step_box.get_center())
        step_group.align_to(step_box, LEFT).shift(RIGHT * 0.25)

        self.play(Create(step_box), FadeIn(step_group), run_time=1.0)

        variable_box = RoundedRectangle(width=5.8, height=1.35, corner_radius=0.14)
        variable_box.set_fill(TEAL_E, opacity=0.10)
        variable_box.set_stroke(TEAL_C, width=2)
        variable_box.next_to(step_box, DOWN, buff=0.35)

        variable_title = Text("State / Variables", font_size=22, color=TEAL_B)
        variable_title.next_to(variable_box.get_top(), DOWN, buff=0.15)

        variable_text = Text("Waiting for updates...", font_size=18)
        variable_text.move_to(variable_box.get_center()).shift(DOWN * 0.1)

        self.play(
            Create(variable_box),
            FadeIn(variable_title),
            FadeIn(variable_text),
            run_time=0.9
        )

        active_pointer_labels = VGroup()

        max_steps = max(len(execution_steps), len(NARRATION_STEPS))
        steps_to_render = execution_steps[:max_steps]

        for idx, step_data in enumerate(steps_to_render):
            details = step_data.get("details", {}) if isinstance(step_data, dict) else {}
            step_number = step_data.get("step", idx + 1) if isinstance(step_data, dict) else idx + 1
            action = step_data.get("action", "Process current state") if isinstance(step_data, dict) else "Process current state"

            narration_text = ""
            if idx < len(NARRATION_STEPS):
                narration_text = self.safe_text(NARRATION_STEPS[idx], 70)

            new_header = Text(f"Step {step_number}", font_size=24, color=YELLOW_B)
            new_action = Text(self.safe_text(action, 36), font_size=24)
            new_details = Text(self.format_details(details), font_size=18, color=GREY_A)

            new_group = VGroup(new_header, new_action, new_details)
            new_group.arrange(DOWN, aligned_edge=LEFT, buff=0.16)
            new_group.move_to(step_box.get_center())
            new_group.align_to(step_box, LEFT).shift(RIGHT * 0.25)

            state_text_value = narration_text if narration_text else self.format_details(details)
            new_variable_text = Text(state_text_value, font_size=18)
            new_variable_text.move_to(variable_box.get_center()).shift(DOWN * 0.1)

            animations = [
                ReplacementTransform(step_group, new_group),
                ReplacementTransform(variable_text, new_variable_text),
            ]

            for cell in sequence_cells:
                animations.append(cell[0].animate.set_stroke(WHITE, width=2).set_fill(BLACK, opacity=0))

            pointer_visuals = VGroup()
            for key, ptr_idx in self.pointer_candidates(details):
                if 0 <= ptr_idx < len(sequence_cells):
                    color = self.pointer_color(key)
                    animations.append(
                        sequence_cells[ptr_idx][0].animate.set_stroke(color, width=4).set_fill(color, opacity=0.18)
                    )
                    label = Text(key, font_size=18, color=color)
                    label.next_to(sequence_cells[ptr_idx], UP, buff=0.12)
                    pointer_visuals.add(label)

            if len(active_pointer_labels) > 0:
                animations.append(FadeOut(active_pointer_labels))

            if len(pointer_visuals) > 0:
                animations.append(FadeIn(pointer_visuals))

            active_pointer_labels = pointer_visuals

            self.play(*animations, run_time=1.2)
            step_group = new_group
            variable_text = new_variable_text

            if narration_text:
                self.wait(1.4)
            else:
                self.wait(1.0)

        result_text = None
        if isinstance(example_input, dict) and "output" in example_input:
            result_text = f"Output: {self.safe_text(example_input['output'], 30)}"
        elif execution_steps:
            last_details = execution_steps[min(len(execution_steps), len(steps_to_render)) - 1].get("details", {})
            if isinstance(last_details, dict):
                for result_key in ["result", "answer", "found", "maxProfit", "sum", "status", "value", "variable"]:
                    if result_key in last_details:
                        result_text = f"{result_key}: {self.safe_text(last_details[result_key], 30)}"
                        break

        summary_box = RoundedRectangle(width=12.5, height=1.05, corner_radius=0.12)
        summary_box.set_fill(PURPLE_E, opacity=0.14)
        summary_box.set_stroke(PURPLE_C, width=2)
        summary_box.to_edge(DOWN).shift(UP * 0.15)

        summary = Text(result_text or "Visualization complete", font_size=24, color=PURPLE_B)
        summary.move_to(summary_box.get_center())

        self.play(Create(summary_box), FadeIn(summary), run_time=1.0)
        self.wait(2.2)
`;
}

module.exports = generateVisualizationScript;
