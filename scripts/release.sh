#!/bin/bash
# Release helper script for ChargeMap
# Usage: ./scripts/release.sh 0.7.2

set -e

VERSION=$1

if [ -z "$VERSION" ]; then
  echo "❌ Usage: $0 <version>"
  echo "   Example: $0 0.7.2"
  exit 1
fi

echo "📦 Creating release v$VERSION"
echo ""

# Check if we're on dev branch
BRANCH=$(git rev-parse --abbrev-ref HEAD)
if [ "$BRANCH" != "dev" ]; then
  echo "⚠️  Warning: You're on branch '$BRANCH', not 'dev'"
  read -p "Continue anyway? (y/N) " -n 1 -r
  echo
  if [[ ! $REPLY =~ ^[Yy]$ ]]; then
    exit 1
  fi
fi

# Update package.json
echo "1️⃣  Updating package.json to version $VERSION..."
npm version $VERSION --no-git-tag-version
echo "   ✅ package.json updated"

# Update Chart.yaml if it exists
if [ -f "charge-map-chart/Chart.yaml" ]; then
  echo "2️⃣  Updating Chart.yaml..."
  sed -i "s/^version:.*/version: $VERSION/" charge-map-chart/Chart.yaml
  sed -i "s/^appVersion:.*/appVersion: \"$VERSION\"/" charge-map-chart/Chart.yaml
  echo "   ✅ Chart.yaml updated"
fi

# Update values.yaml image tags if exists
if [ -f "charge-map-chart/values.yaml" ]; then
  echo "3️⃣  Updating values.yaml image tags..."
  sed -i "s/tag:.*/tag: \"$VERSION\"/" charge-map-chart/values.yaml
  echo "   ✅ values.yaml updated"
fi

# Commit the changes
echo "4️⃣  Committing version bump..."
git add package.json charge-map-chart/
git commit -m "chore: bump version to $VERSION" || echo "   ⚠️  No changes to commit"

# Push to dev
echo "5️⃣  Pushing to dev branch..."
git push origin dev

# Create tag
echo "6️⃣  Creating and pushing tag v$VERSION..."
git tag v$VERSION
git push origin v$VERSION

echo ""
echo "✅ Release v$VERSION created!"
echo ""
echo "📊 Next steps:"
echo "   1. Monitor CI/CD: https://github.com/${GITHUB_REPOSITORY:-Nokius/highpower-chargemap}/actions"
echo "   2. Check Docker images: https://github.com/${GITHUB_REPOSITORY:-Nokius/highpower-chargemap}/pkgs/container/highpower-chargemap"
echo "   3. Verify deployment in Kubernetes"
echo ""
echo "🎉 Release complete!"

