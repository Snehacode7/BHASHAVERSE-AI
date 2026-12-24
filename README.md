# 🌍 BHASHAVERSE AI
### Learn Without Language Barriers — शिक्षा अब अपनी भाषा में!

**BHASHAVERSE AI** is an AI-powered multilingual learning platform designed to make education more accessible, interactive, and personalized for students by allowing them to learn complex concepts in their preferred languages.

The platform aims to reduce language barriers in education, especially for students who understand concepts better in their native or regional languages.

🔗 **Live Demo:** https://bhashaverse-ai-beta.vercel.app/  
💻 **GitHub Repository:** https://github.com/Snehacode7/BHASHAVERSE-AI

---

## 🎯 The Problem

Many students struggle to understand academic concepts because educational resources and explanations are often available in languages they are not comfortable with.

This creates a language barrier that can affect:
- Conceptual understanding.
- Learning confidence.
- Access to quality educational resources.
- Participation in technology and STEM education.

Students should not have to struggle with a language before they can understand a subject.

## 💡 Our Solution

BHASHAVERSE AI is designed to make learning more inclusive through multilingual AI tutoring, interactive concept exploration, textbook-grounded assistance, and personalized learning experiences.

Students can explore academic concepts, ask questions, understand difficult topics, and practice what they learn in their preferred languages.

**Our vision:** Every student should have the opportunity to learn in a language they understand.

---

## ✨ Key Features

### 1. 🌐 Multilingual AI Learning
- Support for 15 Indian and global languages.
- Language-aware learning experiences.
- Voice input and read-aloud capabilities where supported.
- Designed to make regional-language learning more accessible.

### 2. 🤖 Bhasha Bot — AI Learning Companion
- AI-powered conversational learning assistant.
- Explanations adapted to the learner's selected language.
- Step-by-step concept explanations.
- Examples, hints, and follow-up practice questions.
- Designed to make complex topics easier to understand.

### 3. 🌌 Interactive 3D Learning Universe
- Immersive learning environment built with Three.js.
- Interactive 3D learning elements.
- Bhasha Bot mascot.
- Visual exploration of educational concepts.

### 4. 🔬 Interactive Concept Labs
Explore dedicated learning environments for Science, Mathematics, and Coding.

- 9 concept labs.
- Visual and interactive learning experiences.
- Concept-focused exploration.

### 5. 📚 Textbook Intelligence
- PDF and text-based textbook processing.
- AI-powered retrieval from uploaded learning material.
- Grounded answers based on available textbook content.
- Designed to help students understand their own study resources.

### 6. 🧠 MindTrace & BlindSpot
Learning-focused diagnostic experiences designed to:
- Identify areas where learners need more practice.
- Highlight possible knowledge gaps.
- Support more targeted learning.

### 7. 🎮 Gamified Learning
- XP-based learning progression.
- Learning streaks.
- Achievements and missions.
- Progress tracking.
- Rewards linked to learning activities.

### 8. 📈 Personalized Learning Progress
- Track learning activity.
- Monitor progress.
- Explore lessons and missions.
- Encourage consistent learning.

---

## 🛠️ Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite |
| Backend | Node.js, Express.js |
| AI | Google Gemini API |
| Database | Supabase PostgreSQL |
| Authentication | Supabase Auth |
| File Storage | Supabase Storage |
| 3D Visualization | Three.js |
| AI Retrieval | Text extraction and Retrieval-Augmented Generation (RAG) |
| Frontend Hosting | Vercel |
| Backend Hosting | Render |

---

## 🏗️ System Architecture

```text
                 STUDENT
                    |
                    v
          React + TypeScript
              (Vercel)
                    |
                    v
           Express.js Backend
               (Render)
             /     |      \
            /      |       \
           v       v        v
        Gemini  Supabase   RAG
         API    PostgreSQL  Pipeline
                  |
          -----------------
          |       |       |
         Auth   Storage  Progress
```

### Architecture Highlights
- React-based frontend communicates with the Express backend.
- Gemini API powers AI-assisted learning experiences.
- Supabase manages authentication, database operations, and storage.
- Backend endpoints handle protected operations.
- Row Level Security (RLS) helps protect database access.
- Server-authoritative learning progress and XP verification help prevent client-side manipulation.

---

## 🚀 Getting Started

### Prerequisites

Make sure you have:
- Node.js installed.
- npm or Yarn.
- A Supabase project.
- A Google Gemini API key.

### 1. Clone the Repository

```bash
git clone https://github.com/Snehacode7/BHASHAVERSE-AI.git
```

### 2. Navigate to the Project

```bash
cd BHASHAVERSE-AI/bhashaverse-ai
```

### 3. Install Dependencies

```bash
npm install
```

### 4. Configure Environment Variables

Create the required environment configuration files.

**Frontend environment variables:**

```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
VITE_API_BASE_URL=your_backend_api_url
```

**Backend environment variables:**

```env
NODE_ENV=development
SUPABASE_URL=your_supabase_project_url
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
GEMINI_API_KEY=your_gemini_api_key
ALLOWED_ORIGINS=http://localhost:3000
```

Replace the example values with your own credentials.

**Important Security Notes:**
- Never commit `.env` files.
- Never expose `SUPABASE_SERVICE_ROLE_KEY` in frontend code.
- Never expose `GEMINI_API_KEY` in public client-side code.
- Keep backend secrets only in the backend environment.
- Configure production environment variables separately.

### 5. Run the Application

Check the scripts available in `package.json` and use the appropriate development command.

For example:

```bash
npm run dev
```

Build the project:

```bash
npm run build
```

---

## ☁️ Deployment

The current deployment architecture uses:

| Service | Platform |
|---|---|
| Frontend | Vercel |
| Backend | Render |
| Database | Supabase |
| Authentication | Supabase Auth |
| AI Services | Google Gemini API |

**Live Application:** https://bhashaverse-ai-beta.vercel.app/

**Backend Health Endpoint:** https://bhashaverse-ai.onrender.com/api/health

---

## 🔐 Security & Reliability

Security and reliability are important parts of the project.

- Supabase Row Level Security (RLS).
- Authenticated backend operations.
- Server-side verification of learning progress and XP.
- Environment-based secret management.
- Backend CORS origin restrictions.
- Private file storage and controlled file access.
- Input validation and sanitization for relevant AI tutor operations.

Security configurations should be maintained when extending the application.

---

## 🌱 Social Impact

BHASHAVERSE AI aims to contribute to more inclusive and accessible education.

Its intended impact includes:

- Reducing language barriers in learning.
- Supporting students from regional-language backgrounds.
- Making STEM concepts easier to explore.
- Encouraging self-paced learning.
- Improving access to educational explanations.
- Promoting confidence and curiosity among learners.

**We believe language should be a bridge to knowledge, not a barrier.**

---

## 🔮 Future Scope

Potential future improvements include:

- More regional and international languages.
- Improved speech and pronunciation experiences.
- More interactive 3D simulations.
- Expanded subject coverage.
- Better personalized learning recommendations.
- Additional accessibility features.
- More advanced textbook-grounded learning.

---

## 🤖 AI Assistance & Development Transparency

BHASHAVERSE AI is an original project idea developed with AI-assisted development.

**Google AI Studio was used as an AI-assisted development tool** during the implementation process, including assistance with code generation, feature development, debugging, and refinement.

Other technologies and services, including React, TypeScript, Express, Gemini API, Supabase, and Three.js, were integrated to build the application.

The project concept, problem identification, product direction, feature planning, development decisions, integration, testing, and deployment were driven by the project creator.

AI assistance is disclosed here to maintain transparency about the development process.

---

## 👩‍💻 Created By

**Sneha Yadav**

B.Tech Computer Science & Engineering Student

**Project:** BHASHAVERSE AI

*An original idea to make education more inclusive, accessible, and language-friendly.*

---

### 💙 Final Thought

**"Learn in your language. Explore without limits. Grow with knowledge."**

BHASHAVERSE AI — Because every language deserves a place in education.

