// Manually exported aggregate development evidence from local SuezAI. No live connection.
export const academySnapshot = {
  "schema": "suezai-learning-projection-v1",
  "vertical": "treasury",
  "exported_at": "2026-11-29T17:18:40.952101+00:00",
  "mode": "manual_local_snapshot",
  "live_sync": false,
  "agent": "Senior Quantitative Analyst & Systematic Trader",
  "curriculum_sha256": "476c8ea4ab0389f2c0e099d807dcfac06c8997a211e1f2738b6086bde2f1c186",
  "study_examples": 14,
  "evaluation_examples": 6,
  "modules": [
    {
      "id": "market",
      "name": "Market microstructure",
      "study": 3,
      "evaluation": 1,
      "competency": "not_independently_validated"
    },
    {
      "id": "macro",
      "name": "Macroeconomics and news",
      "study": 2,
      "evaluation": 1,
      "competency": "not_independently_validated"
    },
    {
      "id": "risk",
      "name": "Risk management",
      "study": 2,
      "evaluation": 1,
      "competency": "not_independently_validated"
    },
    {
      "id": "research",
      "name": "Quantitative research",
      "study": 3,
      "evaluation": 1,
      "competency": "not_independently_validated"
    },
    {
      "id": "strategy",
      "name": "Strategy families",
      "study": 2,
      "evaluation": 1,
      "competency": "not_independently_validated"
    },
    {
      "id": "review",
      "name": "Evidence and human review",
      "study": 2,
      "evaluation": 1,
      "competency": "not_independently_validated"
    }
  ],
  "exams": [
    {
      "model": "qwen3.5:4b",
      "status": "completed",
      "score": 5,
      "total": 5
    },
    {
      "model": "qwen2.5-coder:7b",
      "status": "failed",
      "score": null,
      "total": 5
    }
  ],
  "exam_kind": "five-question open-book methodology exercise",
  "weight_training": false,
  "fine_tuning_approved": false,
  "production_ready": false,
  "publisher": {
    "available": true,
    "training_pairs": 720
  },
  "limitations": [
    "Seed corpus pending human domain review.",
    "Exam result is not a trading skill certification.",
    "Snapshot is shared development evidence, not the signed-in user's learning history.",
    "No live sync, weight training or automated strategy approval."
  ]
};
